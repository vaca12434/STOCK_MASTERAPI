
import {
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Rol } from '../entidades/rol.enum';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import type { AuthenticatedUser } from './authenticated-user.interface';
import { CurrentUser } from './current-user.decorator';
import { CrearUsuarioDto } from './dto/crear-usuario.dto';
import { UsuariosService } from './usuarios.service';
import { UsuarioPublico } from './usuarios.service';

@ApiTags('usuarios')
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Get('yo')
  @UseGuards(AuthGuard('jwt'))
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Consultar el usuario autenticado' })
  @ApiOkResponse({ type: UsuarioPublico })
  @ApiUnauthorizedResponse({ description: 'Token ausente, inválido o vencido' })
  @ApiNotFoundResponse({ description: 'El usuario autenticado ya no existe' })
  getCurrentUser(
    @CurrentUser() authenticatedUser: AuthenticatedUser,
  ): Promise<UsuarioPublico> {
    return this.usuariosService.findPublicById(authenticatedUser.id);
  }

  @Post()
  @UseGuards(AuthGuard('jwt'), RolesGuard)
  @Roles(Rol.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Crear un usuario BODEGUERO o CONSULTOR',
    description: 'Solo el administrador puede crear usuarios.',
  })
  @ApiCreatedResponse({ type: UsuarioPublico })
  @ApiUnauthorizedResponse({ description: 'Token ausente o inválido' })
  @ApiConflictResponse({ description: 'Correo registrado o rol no permitido' })
  createUser(@Body() dto: CrearUsuarioDto): Promise<UsuarioPublico> {
    return this.usuariosService.createUser(dto);
  }
}
