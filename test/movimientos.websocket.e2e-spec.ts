import {
  ConflictException,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test, TestingModule } from '@nestjs/testing';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtStrategy } from '../src/auth/jwt.strategy';
import { RolesGuard } from '../src/auth/roles.guard';
import { Rol } from '../src/entidades/rol.enum';
import { TipoMovimiento } from '../src/entidades/tipo-movimiento.enum';
import { MovimientoRespuesta } from '../src/movimientos/movimiento-respuesta';
import { MovimientosController } from '../src/movimientos/movimientos.controller';
import {
  EXISTENCIAS_ACTUALIZADAS_EVENT,
  MOVIMIENTO_REGISTRADO_EVENT,
  MovimientosGateway,
  NotificacionExistencias,
  NotificacionMovimiento,
} from '../src/movimientos/movimientos.gateway';
import { MovimientosService } from '../src/movimientos/movimientos.service';

const TEST_SECRET = 'test-secret-with-at-least-thirty-two-characters';

const MOVIMIENTO: MovimientoRespuesta = {
  id: 1,
  tipo: TipoMovimiento.ENTRADA,
  cantidad: 5,
  fecha: new Date('2026-04-01T10:00:00.000Z'),
  producto: { id: 3, nombre: 'Arroz' },
  stockActual: 15,
  usuario: { id: 5, correo: 'bodeguero@ejemplo.com', rol: Rol.BODEGUERO },
};

describe('Notificaciones de movimientos por WebSocket', () => {
  let app: INestApplication<App>;
  let jwtService: JwtService;
  let servicio: { crear: jest.Mock };
  let url: string;
  const sockets = new Set<Socket>();

  function tokenDe(rol: Rol = Rol.BODEGUERO): string {
    return jwtService.sign({ sub: 5, rol });
  }

  function conectar(token?: string): Promise<Socket> {
    const socket = io(`${url}/movimientos`, {
      auth: token ? { token } : {},
      reconnection: false,
      timeout: 2000,
      forceNew: true,
    });
    sockets.add(socket);

    return new Promise((resolve, reject) => {
      socket.once('connect', () => resolve(socket));
      socket.once('connect_error', (error) => {
        socket.disconnect();
        reject(error);
      });
    });
  }

  beforeAll(async () => {
    servicio = { crear: jest.fn().mockResolvedValue(MOVIMIENTO) };
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        PassportModule,
        JwtModule.register({
          secret: TEST_SECRET,
          signOptions: { expiresIn: '1h' },
        }),
      ],
      controllers: [MovimientosController],
      providers: [
        MovimientosGateway,
        JwtStrategy,
        RolesGuard,
        { provide: MovimientosService, useValue: servicio },
        {
          provide: ConfigService,
          useValue: new ConfigService({ JWT_SECRET: TEST_SECRET }),
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    jwtService = app.get(JwtService);
    await app.listen(0);
    url = await app.getUrl();
  });

  afterAll(async () => {
    for (const socket of sockets) {
      socket.disconnect();
    }
    await app.close();
  });

  beforeEach(() => {
    servicio.crear.mockReset().mockResolvedValue(MOVIMIENTO);
  });

  it('rechaza conexiones sin token, con token inválido o vencido', async () => {
    const vencido = jwtService.sign(
      { sub: 5, rol: Rol.BODEGUERO },
      { expiresIn: -1 },
    );

    await expect(conectar()).rejects.toThrow('Unauthorized');
    await expect(conectar('token.invalido')).rejects.toThrow('Unauthorized');
    await expect(conectar(vencido)).rejects.toThrow('Unauthorized');
  });

  it('rechaza un JWT válido que no contiene un rol reconocido', async () => {
    const token = jwtService.sign({ sub: 5, rol: 'DESCONOCIDO' });

    await expect(conectar(token)).rejects.toThrow('Unauthorized');
  });

  it('notifica a un usuario autenticado al registrar un movimiento', async () => {
    const socket = await conectar(tokenDe(Rol.CONSULTOR));
    const notificacion = new Promise<NotificacionMovimiento>((resolve) => {
      socket.once(MOVIMIENTO_REGISTRADO_EVENT, resolve);
    });

    await request(app.getHttpServer())
      .post('/movimientos/entradas')
      .set('Authorization', `Bearer ${tokenDe()}`)
      .send({ productoId: 3, cantidad: 5 })
      .expect(201);

    await expect(notificacion).resolves.toEqual({
      tipo: TipoMovimiento.ENTRADA,
      producto: { id: 3, nombre: 'Arroz' },
    });
  });

  it('emite las existencias actualizadas solo después de registrar el movimiento', async () => {
    const socket = await conectar(tokenDe(Rol.CONSULTOR));
    const notificacion = new Promise<NotificacionExistencias>((resolve) => {
      socket.once(EXISTENCIAS_ACTUALIZADAS_EVENT, resolve);
    });

    await request(app.getHttpServer())
      .post('/movimientos/entradas')
      .set('Authorization', `Bearer ${tokenDe()}`)
      .send({ productoId: 3, cantidad: 5 })
      .expect(201);

    await expect(notificacion).resolves.toEqual({
      producto: { id: 3, nombre: 'Arroz' },
      stockActual: 15,
    });
  });

  it('no notifica cuando el servicio rechaza el movimiento', async () => {
    const socket = await conectar(tokenDe());
    let notificado = false;
    socket.once(MOVIMIENTO_REGISTRADO_EVENT, () => {
      notificado = true;
    });
    servicio.crear.mockRejectedValueOnce(
      new ConflictException('Stock insuficiente'),
    );

    await request(app.getHttpServer())
      .post('/movimientos/salidas')
      .set('Authorization', `Bearer ${tokenDe()}`)
      .send({ productoId: 3, cantidad: 50 })
      .expect(409);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(notificado).toBe(false);
  });
});
