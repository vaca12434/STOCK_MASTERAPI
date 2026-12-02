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
    const sendMail = jest.fn().mockResolvedValue({ messageId: 'test' });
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
    const mensaje = sendMail.mock.calls[0][0] as {
      html: string;
      to: string;
      subject: string;
    };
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
});
