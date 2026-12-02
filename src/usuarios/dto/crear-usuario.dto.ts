
import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Rol } from '../../entidades/rol.enum';

export class CrearUsuarioDto {
  @ApiProperty({ example: 'usuario@ejemplo.com' })
  @IsEmail()
  @MaxLength(254)
  correo!: string;

  @ApiProperty({ minLength: 8, maxLength: 72 })
  @MinLength(8)
  @MaxLength(72)
  contrasena!: string;

  @ApiProperty({
    enum: [Rol.BODEGUERO, Rol.CONSULTOR],
    example: Rol.BODEGUERO,
  })
  @IsIn([Rol.BODEGUERO, Rol.CONSULTOR])
  rol!: Rol.BODEGUERO | Rol.CONSULTOR;
}
