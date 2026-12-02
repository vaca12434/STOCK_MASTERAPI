import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { JwtService } from '@nestjs/jwt';
import { Namespace, Socket } from 'socket.io';
import { JwtStrategy } from '../auth/jwt.strategy';
import { MovimientoRespuesta } from './movimiento-respuesta';

export const MOVIMIENTO_REGISTRADO_EVENT = 'movimientoRegistrado';
export const EXISTENCIAS_ACTUALIZADAS_EVENT = 'existenciasActualizadas';

export interface NotificacionMovimiento {
  tipo: MovimientoRespuesta['tipo'];
  producto: MovimientoRespuesta['producto'];
}

export interface NotificacionExistencias {
  producto: MovimientoRespuesta['producto'];
  stockActual: number;
}

@WebSocketGateway({ namespace: '/movimientos' })
export class MovimientosGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  private server!: Namespace;

  private readonly conexiones = new Set<string>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly jwtStrategy: JwtStrategy,
  ) {}

  afterInit(server: Namespace): void {
    server.use((client, next) => {
      void this.autenticar(client)
        .then(() => next())
        .catch(() => next(new Error('Unauthorized')));
    });
  }

  handleConnection(client: Socket): void {
    this.conexiones.add(client.id);
  }

  handleDisconnect(client: Socket): void {
    this.conexiones.delete(client.id);
  }

  notificarMovimientoRegistrado(movimiento: MovimientoRespuesta): void {
    const notificacion: NotificacionMovimiento = {
      tipo: movimiento.tipo,
      producto: movimiento.producto,
    };
    for (const socketId of this.conexiones) {
      this.server.to(socketId).emit(MOVIMIENTO_REGISTRADO_EVENT, notificacion);
    }
  }

  notificarExistenciasActualizadas(movimiento: MovimientoRespuesta): void {
    if (movimiento.stockActual === undefined) {
      return;
    }
    const notificacion: NotificacionExistencias = {
      producto: movimiento.producto,
      stockActual: movimiento.stockActual,
    };
    for (const socketId of this.conexiones) {
      this.server
        .to(socketId)
        .emit(EXISTENCIAS_ACTUALIZADAS_EVENT, notificacion);
    }
  }

  private async autenticar(client: Socket): Promise<void> {
    const token = this.obtenerToken(client);
    const payload =
      await this.jwtService.verifyAsync<Record<string, unknown>>(token);
    this.jwtStrategy.validate(payload);
  }

  private obtenerToken(client: Socket): string {
    const token: unknown = client.handshake.auth?.token;
    if (typeof token === 'string' && token.length > 0) {
      return token;
    }

    const authorization = client.handshake.headers.authorization;
    const coincidencia =
      typeof authorization === 'string'
        ? /^Bearer\s+(\S+)$/i.exec(authorization)
        : null;
    if (coincidencia) {
      return coincidencia[1];
    }

    throw new Error('Missing authentication token');
  }
}
