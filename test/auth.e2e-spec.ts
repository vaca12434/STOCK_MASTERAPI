
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { DeepPartial, FindOneOptions } from 'typeorm';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import type { JwtPayload } from '../src/auth/jwt-payload.interface';
import { JwtStrategy } from '../src/auth/jwt.strategy';
import { RolesGuard } from '../src/auth/roles.guard';
import { Rol } from '../src/entidades/rol.enum';
import { Usuario } from '../src/entidades/usuario.entity';
import { UsuariosController } from '../src/usuarios/usuarios.controller';
import { UsuariosService } from '../src/usuarios/usuarios.service';

const TEST_SECRET = 'test-secret-with-at-least-thirty-two-characters';
const TEST_PASSWORD = 'Clave-segura-123';

function accessTokenFrom(body: unknown): string {
  if (
    typeof body !== 'object' ||
    body === null ||
    !('accessToken' in body) ||
    typeof body.accessToken !== 'string'
  ) {
    throw new Error('La respuesta de login no contiene un JWT.');
  }

  return body.accessToken;
}

function messageFrom(body: unknown): string {
  if (
    typeof body !== 'object' ||
    body === null ||
    !('message' in body) ||
    typeof body.message !== 'string'
  ) {
    throw new Error('La respuesta de error no contiene un mensaje.');
  }

  return body.message;
}

class MemoryUsuarioRepository {
  private readonly users: Usuario[] = [];
  private nextId = 1;

  clear(): void {
    this.users.length = 0;
    this.nextId = 1;
  }

  findOne(options: FindOneOptions<Usuario>): Promise<Usuario | null> {
    const where = Array.isArray(options.where)
      ? options.where[0]
      : options.where;

    if (!where) {
      return Promise.resolve(null);
    }

    return Promise.resolve(
      this.users.find(
        (user) =>
          (where.id === undefined || where.id === user.id) &&
          (where.correo === undefined || where.correo === user.correo) &&
          (where.rol === undefined || where.rol === user.rol),
      ) ?? null,
    );
  }

  create(values: DeepPartial<Usuario>): Usuario {
    return Object.assign(new Usuario(), values);
  }

  save(user: Usuario): Promise<Usuario> {
    user.id = this.nextId;
    this.nextId += 1;
    this.users.push(user);
    return Promise.resolve(user);
  }
}

describe('Autenticación y usuarios (e2e)', () => {
  let app: INestApplication<App>;
  let repository: MemoryUsuarioRepository;
  let jwtService: JwtService;

  async function createTestUser(
    correo: string,
    rol: Rol,
  ): Promise<Usuario> {
    const contrasenaHash = await bcrypt.hash(TEST_PASSWORD, 12);

    const usuario = repository.create({
      correo,
      contrasenaHash,
      rol,
    });

    return repository.save(usuario);
  }

  async function tokenFor(
    correo: string,
    rol: Rol,
  ): Promise<string> {
    const usuario = await createTestUser(correo, rol);

    return jwtService.signAsync({
      sub: usuario.id,
      rol: usuario.rol,
    });
  }

  beforeAll(async () => {
    repository = new MemoryUsuarioRepository();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        PassportModule,
        JwtModule.register({
          secret: TEST_SECRET,
          signOptions: { expiresIn: '1h' },
        }),
      ],
      controllers: [AuthController, UsuariosController],
      providers: [
        AuthService,
        UsuariosService,
        JwtStrategy,
        RolesGuard,
        {
          provide: getRepositoryToken(Usuario),
          useValue: repository,
        },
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
    await app.init();
  });

  beforeEach(() => repository.clear());

  afterAll(async () => {
    await app.close();
  });

  it('deshabilita el registro público de usuarios', async () => {
    await request(app.getHttpServer())
      .post('/auth/registro')
      .send({
        correo: 'persona@ejemplo.com',
        contrasena: TEST_PASSWORD,
      })
      .expect(404);
  });

  it('inicia sesión y genera un JWT sin exponer el hash', async () => {
    const usuario = await createTestUser(
      'persona@ejemplo.com',
      Rol.CONSULTOR,
    );

    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        correo: usuario.correo,
        contrasena: TEST_PASSWORD,
      })
      .expect(200);

    const payload = jwtService.verify<JwtPayload>(
      accessTokenFrom(response.body),
    );

    expect(payload.sub).toBe(usuario.id);
    expect(payload.rol).toBe(Rol.CONSULTOR);
    expect(payload).not.toHaveProperty('contrasenaHash');

    expect(response.body).toMatchObject({
      usuario: {
        id: usuario.id,
        correo: 'persona@ejemplo.com',
        rol: Rol.CONSULTOR,
      },
    });

    expect(response.body).not.toHaveProperty('contrasenaHash');
  });

  it('rechaza un inicio de sesión con contraseña incorrecta', async () => {
    await createTestUser('persona@ejemplo.com', Rol.CONSULTOR);

    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        correo: 'persona@ejemplo.com',
        contrasena: 'Otra-clave-123',
      })
      .expect(401);

    expect(messageFrom(response.body)).toBe(
      'Credenciales incorrectas.',
    );
  });

  it('rechaza un inicio de sesión con un usuario inexistente', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        correo: 'inexistente@ejemplo.com',
        contrasena: TEST_PASSWORD,
      })
      .expect(401);
  });

  it('protege la consulta de usuario cuando falta el token', async () => {
    await request(app.getHttpServer())
      .get('/usuarios/yo')
      .expect(401);
  });

  it('rechaza tokens inválidos y vencidos', async () => {
    await request(app.getHttpServer())
      .get('/usuarios/yo')
      .set('Authorization', 'Bearer token.invalido')
      .expect(401);

    const expiredToken = jwtService.sign(
      { sub: 1, rol: Rol.CONSULTOR },
      { expiresIn: -1 },
    );

    await request(app.getHttpServer())
      .get('/usuarios/yo')
      .set('Authorization', `Bearer ${expiredToken}`)
      .expect(401);
  });

  it('devuelve el usuario autenticado a partir de la identidad del JWT', async () => {
    const usuario = await createTestUser(
      'persona@ejemplo.com',
      Rol.CONSULTOR,
    );

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        correo: usuario.correo,
        contrasena: TEST_PASSWORD,
      })
      .expect(200);

    const response = await request(app.getHttpServer())
      .get('/usuarios/yo')
      .set('Authorization', `Bearer ${accessTokenFrom(login.body)}`)
      .expect(200);

    expect(response.body).toEqual({
      id: usuario.id,
      correo: usuario.correo,
      rol: Rol.CONSULTOR,
    });

    expect(response.body).not.toHaveProperty('contrasenaHash');
  });

  it('rechaza crear usuarios cuando falta el token', async () => {
    await request(app.getHttpServer())
      .post('/usuarios')
      .send({
        correo: 'nuevo@ejemplo.com',
        contrasena: TEST_PASSWORD,
        rol: Rol.CONSULTOR,
      })
      .expect(401);
  });

  it('impide que un CONSULTOR cree usuarios', async () => {
    const token = await tokenFor(
      'consultor@ejemplo.com',
      Rol.CONSULTOR,
    );

    await request(app.getHttpServer())
      .post('/usuarios')
      .set('Authorization', `Bearer ${token}`)
      .send({
        correo: 'nuevo@ejemplo.com',
        contrasena: TEST_PASSWORD,
        rol: Rol.CONSULTOR,
      })
      .expect(403);
  });

  it('impide que un BODEGUERO cree usuarios', async () => {
    const token = await tokenFor(
      'bodeguero@ejemplo.com',
      Rol.BODEGUERO,
    );

    await request(app.getHttpServer())
      .post('/usuarios')
      .set('Authorization', `Bearer ${token}`)
      .send({
        correo: 'nuevo@ejemplo.com',
        contrasena: TEST_PASSWORD,
        rol: Rol.CONSULTOR,
      })
      .expect(403);
  });

  it('permite que ADMIN cree un BODEGUERO sin exponer su hash', async () => {
    const token = await tokenFor('admin@ejemplo.com', Rol.ADMIN);

    const response = await request(app.getHttpServer())
      .post('/usuarios')
      .set('Authorization', `Bearer ${token}`)
      .send({
        correo: 'bodeguero@ejemplo.com',
        contrasena: TEST_PASSWORD,
        rol: Rol.BODEGUERO,
      })
      .expect(201);

    expect(response.body).toMatchObject({
      id: 2,
      correo: 'bodeguero@ejemplo.com',
      rol: Rol.BODEGUERO,
    });

    expect(response.body).not.toHaveProperty('contrasenaHash');
  });

  it('permite que ADMIN cree un CONSULTOR', async () => {
    const token = await tokenFor('admin@ejemplo.com', Rol.ADMIN);

    const response = await request(app.getHttpServer())
      .post('/usuarios')
      .set('Authorization', `Bearer ${token}`)
      .send({
        correo: 'consultor@ejemplo.com',
        contrasena: TEST_PASSWORD,
        rol: Rol.CONSULTOR,
      })
      .expect(201);

    expect(response.body).toMatchObject({
      correo: 'consultor@ejemplo.com',
      rol: Rol.CONSULTOR,
    });
  });

  it('rechaza que ADMIN cree otro administrador', async () => {
    const token = await tokenFor('admin@ejemplo.com', Rol.ADMIN);

    await request(app.getHttpServer())
      .post('/usuarios')
      .set('Authorization', `Bearer ${token}`)
      .send({
        correo: 'otro-admin@ejemplo.com',
        contrasena: TEST_PASSWORD,
        rol: Rol.ADMIN,
      })
      .expect(400);
  });

  it('rechaza correos duplicados al crear usuarios', async () => {
    const token = await tokenFor('admin@ejemplo.com', Rol.ADMIN);

    await createTestUser('existente@ejemplo.com', Rol.CONSULTOR);

    await request(app.getHttpServer())
      .post('/usuarios')
      .set('Authorization', `Bearer ${token}`)
      .send({
        correo: 'existente@ejemplo.com',
        contrasena: TEST_PASSWORD,
        rol: Rol.CONSULTOR,
      })
      .expect(409);
  });

  it('rechaza contraseñas demasiado cortas al crear usuarios', async () => {
    const token = await tokenFor('admin@ejemplo.com', Rol.ADMIN);

    await request(app.getHttpServer())
      .post('/usuarios')
      .set('Authorization', `Bearer ${token}`)
      .send({
        correo: 'nuevo@ejemplo.com',
        contrasena: 'corta',
        rol: Rol.CONSULTOR,
      })
      .expect(400);
  });
});
