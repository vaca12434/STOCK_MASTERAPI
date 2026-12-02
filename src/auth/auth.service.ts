
import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { UsuarioPublico, UsuariosService } from '../usuarios/usuarios.service';
import { LoginDto } from './dto/login.dto';
import { JwtPayload } from './jwt-payload.interface';

@Injectable()
export class AuthService {
  constructor(
    private readonly usuariosService: UsuariosService,
    private readonly jwtService: JwtService,
  ) {}

  async login(
    dto: LoginDto,
  ): Promise<{ accessToken: string; usuario: UsuarioPublico }> {
    const correo = dto.correo.trim().toLowerCase();
    const usuario = await this.usuariosService.findByEmail(correo);

    const passwordMatches = usuario
      ? await bcrypt.compare(dto.contrasena, usuario.contrasenaHash)
      : false;

    if (!usuario || !passwordMatches) {
      throw new UnauthorizedException('Credenciales incorrectas.');
    }

    const payload: JwtPayload = {
      sub: usuario.id,
      rol: usuario.rol,
    };

    const accessToken = await this.jwtService.signAsync(payload);

    return {
      accessToken,
      usuario: {
        id: usuario.id,
        correo: usuario.correo,
        rol: usuario.rol,
      },
    };
  }
}
