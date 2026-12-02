import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { Transporter } from 'nodemailer';
import { TipoMovimiento } from '../entidades/tipo-movimiento.enum';
import { MovimientoRespuesta } from './movimiento-respuesta';

@Injectable()
export class ComprobanteMovimientoService {
  private readonly logger = new Logger(ComprobanteMovimientoService.name);
  private readonly transporter: Transporter | null;

  constructor(private readonly config: ConfigService) {
    const host = this.config.get<string>('SMTP_HOST');
    if (!host) {
      this.transporter = null;
      return;
    }

    this.transporter = nodemailer.createTransport({
      host,
      port: this.config.get<number>('SMTP_PUERTO') ?? 587,
      secure: this.config.get<boolean>('SMTP_SEGURO') ?? false,
      ...(this.config.get<string>('SMTP_USUARIO')
        ? {
            auth: {
              user: this.config.get<string>('SMTP_USUARIO'),
              pass: this.config.get<string>('SMTP_CONTRASENA'),
            },
          }
        : {}),
    });
  }

  async enviar(movimiento: MovimientoRespuesta): Promise<void> {
    const destinatario = movimiento.usuario.correo?.trim();
    if (!destinatario || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destinatario)) {
      this.logger.warn(
        `No se pudo enviar el comprobante del movimiento ${movimiento.id}: el usuario no tiene un correo válido`,
      );
      return;
    }

    if (!this.transporter) {
      this.logger.warn(
        `No se pudo enviar el comprobante del movimiento ${movimiento.id}: SMTP no está configurado`,
      );
      return;
    }

    try {
      const remitente =
        this.config.get<string>('SMTP_REMITENTE') ??
        this.config.get<string>('SMTP_USUARIO');
      await this.transporter.sendMail({
        from: remitente,
        to: destinatario,
        subject: `Comprobante de ${movimiento.tipo.toLowerCase()} de inventario`,
        html: this.generarHtml(movimiento),
      });
    } catch (error: unknown) {
      this.logger.error(
        `Fallo el envío del comprobante del movimiento ${movimiento.id}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  async enviarAlertaAgotamiento(
    movimiento: MovimientoRespuesta,
  ): Promise<void> {
    if (
      movimiento.tipo !== TipoMovimiento.SALIDA ||
      movimiento.stockActual !== 0
    ) {
      return;
    }

    const destinatario = this.config.get<string>('ADMIN_EMAIL')?.trim();
    if (!destinatario || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destinatario)) {
      this.logger.warn(
        `No se pudo enviar la alerta de existencias agotadas del movimiento ${movimiento.id}: ADMIN_EMAIL no es válido`,
      );
      return;
    }

    if (!this.transporter) {
      this.logger.warn(
        `No se pudo enviar la alerta de existencias agotadas del movimiento ${movimiento.id}: SMTP no está configurado`,
      );
      return;
    }

    try {
      const remitente =
        this.config.get<string>('SMTP_REMITENTE') ??
        this.config.get<string>('SMTP_USUARIO');
      await this.transporter.sendMail({
        from: remitente,
        to: destinatario,
        subject: `Existencias agotadas: ${movimiento.producto.nombre}`,
        html: this.generarHtmlAlertaAgotamiento(movimiento),
      });
    } catch (error: unknown) {
      this.logger.error(
        `Fallo el envío de la alerta de existencias agotadas del movimiento ${movimiento.id}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private generarHtml(movimiento: MovimientoRespuesta): string {
    const fecha = movimiento.fecha.toLocaleString('es-CO');
    const tipo =
      movimiento.tipo === TipoMovimiento.ENTRADA ? 'Entrada' : 'Salida';
    return [
      '<!doctype html>',
      '<html lang="es"><body>',
      '<h1>Comprobante de movimiento de inventario</h1>',
      '<ul>',
      `<li>Tipo de operación: ${tipo}</li>`,
      `<li>Producto: ${this.escapeHtml(movimiento.producto.nombre)}</li>`,
      `<li>Cantidad: ${movimiento.cantidad}</li>`,
      `<li>Fecha de registro: ${this.escapeHtml(fecha)}</li>`,
      '</ul>',
      '</body></html>',
    ].join('');
  }

  private generarHtmlAlertaAgotamiento(
    movimiento: MovimientoRespuesta,
  ): string {
    return [
      '<!doctype html>',
      '<html lang="es"><body>',
      '<h1>Existencias agotadas</h1>',
      `<p>Las existencias del producto <strong>${this.escapeHtml(movimiento.producto.nombre)}</strong> se han agotado.</p>`,
      `<p>Identificador del producto: ${movimiento.producto.id}</p>`,
      '<p>Stock actual: 0</p>',
      '</body></html>',
    ].join('');
  }

  private escapeHtml(valor: string): string {
    return valor
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }
}
