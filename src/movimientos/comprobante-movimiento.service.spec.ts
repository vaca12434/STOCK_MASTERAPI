import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer from 'nodemailer';
import { Rol } from '../entidades/rol.enum';
import { TipoMovimiento } from '../entidades/tipo-movimiento.enum';
import { ComprobanteMovimientoService } from './comprobante-movimiento.service';

jest.mock('nodemailer', () => ({
  __esModule: true,
  default: {
    createTransport: jest.fn(),
  },
}));

const MOVIMIENTO = {
  id: 1,
  tipo: TipoMovimiento.ENTRADA,
  cantidad: 5,
  fecha: new Date('2026-04-01T10:00:00.000Z'),
  producto: { id: 3, nombre: 'Arroz & granos' },
  usuario: {
    id: 5,
    correo: 'bodeguero@ejemplo.com',
    rol: Rol.BODEGUERO,
  },
};

describe('ComprobanteMovimientoService', () => {
  it('genera y envía un comprobante HTML con los datos del movimiento', async () => {
    const sendMail = jest
      .fn<
        Promise<{ messageId: string }>,
        [{ html: string; to: string; subject: string }]
      >()
      .mockResolvedValue({ messageId: 'test' });
    jest.mocked(nodemailer.createTransport).mockReturnValue({
      sendMail,
    } as never);
    const config = new ConfigService({
      SMTP_HOST: 'smtp.ejemplo.com',
      SMTP_PUERTO: 587,
      SMTP_SEGURO: false,
      SMTP_USUARIO: 'stockmaster@ejemplo.com',
      SMTP_CONTRASENA: 'secreto-test',
      SMTP_REMITENTE: 'stockmaster@ejemplo.com',
    });
    const service = new ComprobanteMovimientoService(config);

    await service.enviar(MOVIMIENTO);

    expect(sendMail).toHaveBeenCalledTimes(1);
    const mensaje = sendMail.mock.calls[0][0];
    expect(mensaje.to).toBe('bodeguero@ejemplo.com');
    expect(mensaje.subject).toContain('entrada');
    expect(mensaje.html).toContain('Arroz &amp; granos');
    expect(mensaje.html).toContain('Cantidad: 5');
  });

  it('informa un correo inválido sin rechazar el movimiento', async () => {
    const sendMail = jest.fn();
    jest.mocked(nodemailer.createTransport).mockReturnValue({
      sendMail,
    } as never);
    const service = new ComprobanteMovimientoService(
      new ConfigService({ SMTP_HOST: 'smtp.ejemplo.com' }),
    );

    await expect(
      service.enviar({
        ...MOVIMIENTO,
        usuario: { ...MOVIMIENTO.usuario, correo: 'invalido' },
      }),
    ).resolves.toBeUndefined();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('no propaga un fallo SMTP', async () => {
    jest.mocked(nodemailer.createTransport).mockReturnValue({
      sendMail: jest.fn().mockRejectedValue(new Error('SMTP fuera de línea')),
    } as never);
    const service = new ComprobanteMovimientoService(
      new ConfigService({ SMTP_HOST: 'smtp.ejemplo.com' }),
    );

    await expect(service.enviar(MOVIMIENTO)).resolves.toBeUndefined();
  });

  it('envía alerta HTML al administrador cuando una salida agota el stock', async () => {
    const sendMail = jest
      .fn<
        Promise<{ messageId: string }>,
        [{ html: string; to: string; subject: string }]
      >()
      .mockResolvedValue({ messageId: 'test-alerta' });
    jest.mocked(nodemailer.createTransport).mockReturnValue({
      sendMail,
    } as never);
    const service = new ComprobanteMovimientoService(
      new ConfigService({
        SMTP_HOST: 'smtp.ejemplo.com',
        SMTP_USUARIO: 'stockmaster@ejemplo.com',
        ADMIN_EMAIL: 'admin@ejemplo.com',
      }),
    );

    await service.enviarAlertaAgotamiento({
      ...MOVIMIENTO,
      tipo: TipoMovimiento.SALIDA,
      stockActual: 0,
    });

    expect(sendMail).toHaveBeenCalledTimes(1);
    const mensaje = sendMail.mock.calls[0][0];
    expect(mensaje.to).toBe('admin@ejemplo.com');
    expect(mensaje.subject).toContain('Arroz & granos');
    expect(mensaje.html).toContain('Arroz &amp; granos');
    expect(mensaje.html).toContain('existencias');
    expect(mensaje.html).toContain('Stock actual: 0');
  });

  it.each([
    ['una entrada', TipoMovimiento.ENTRADA, 0],
    ['una salida con stock positivo', TipoMovimiento.SALIDA, 1],
  ])('no envía alerta para %s', async (_caso, tipo, stockActual) => {
    const sendMail = jest.fn();
    jest.mocked(nodemailer.createTransport).mockReturnValue({
      sendMail,
    } as never);
    const service = new ComprobanteMovimientoService(
      new ConfigService({
        SMTP_HOST: 'smtp.ejemplo.com',
        ADMIN_EMAIL: 'admin@ejemplo.com',
      }),
    );

    await service.enviarAlertaAgotamiento({
      ...MOVIMIENTO,
      tipo,
      stockActual,
    });

    expect(sendMail).not.toHaveBeenCalled();
  });

  it('registra el error SMTP de la alerta sin propagarlo', async () => {
    jest.mocked(nodemailer.createTransport).mockReturnValue({
      sendMail: jest.fn().mockRejectedValue(new Error('SMTP fuera de línea')),
    } as never);
    const servicio = new ComprobanteMovimientoService(
      new ConfigService({
        SMTP_HOST: 'smtp.ejemplo.com',
        ADMIN_EMAIL: 'admin@ejemplo.com',
      }),
    );
    const errorLogger = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await expect(
      servicio.enviarAlertaAgotamiento({
        ...MOVIMIENTO,
        tipo: TipoMovimiento.SALIDA,
        stockActual: 0,
      }),
    ).resolves.toBeUndefined();

    expect(errorLogger).toHaveBeenCalledWith(
      expect.stringContaining('Fallo el envío de la alerta'),
      expect.any(String),
    );
    errorLogger.mockRestore();
  });
});
