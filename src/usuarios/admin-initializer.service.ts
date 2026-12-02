
import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { QueryFailedError, Repository } from 'typeorm';
import { AppEnvironment } from '../config/env.validation';
import { Rol } from '../entidades/rol.enum';
import { Usuario } from '../entidades/usuario.entity';

@Injectable()
export class AdminInitializerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AdminInitializerService.name);

  constructor(
    @InjectRepository(Usuario)
    private readonly usuariosRepository: Repository<Usuario>,
    private readonly configService: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const adminEmail =
      this.configService.getOrThrow<AppEnvironment['ADMIN_EMAIL']>(
        'ADMIN_EMAIL',
      );

    const adminPassword =
      this.configService.getOrThrow<AppEnvironment['ADMIN_PASSWORD']>(
        'ADMIN_PASSWORD',
      );

    const existingAdmin = await this.usuariosRepository.findOne({
      where: { rol: Rol.ADMIN },
    });

    if (existingAdmin) {
      this.logger.log('El administrador inicial ya existe.');
      return;
    }

    const existingEmail = await this.usuariosRepository.findOne({
      where: { correo: adminEmail },
    });

    if (existingEmail) {
      throw new Error(
        'ADMIN_EMAIL ya pertenece a otro usuario. No se puede crear el administrador.',
      );
    }

    const contrasenaHash = await bcrypt.hash(adminPassword, 12);

    const admin = this.usuariosRepository.create({
      correo: adminEmail,
      contrasenaHash,
      rol: Rol.ADMIN,
    });

    try {
      await this.usuariosRepository.save(admin);
      this.logger.log('Administrador inicial creado correctamente.');
    } catch (error: unknown) {
      if (error instanceof QueryFailedError) {
        const adminCreatedByAnotherInstance =
          await this.usuariosRepository.findOne({
            where: { rol: Rol.ADMIN },
          });

        if (adminCreatedByAnotherInstance) {
          this.logger.log('El administrador ya fue creado por otra instancia.');
          return;
        }
      }

      throw error;
    }
  }
}
