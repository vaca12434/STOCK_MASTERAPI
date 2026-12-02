import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { LoginRateLimit } from '../config/rate-limit.config';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { LoginRespuestaDto } from './dto/login-respuesta.dto';

@ApiTags('autenticación')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @LoginRateLimit()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Iniciar sesión y obtener un JWT',
    description: 'Endpoint público para obtener un token de acceso.',
  })
  @ApiOkResponse({ type: LoginRespuestaDto })
  @ApiBadRequestResponse({ description: 'Datos de entrada inválidos' })
  @ApiUnauthorizedResponse({ description: 'Credenciales incorrectas' })
  @ApiTooManyRequestsResponse({
    description: 'Se superó el límite de solicitudes de inicio de sesión',
  })
  login(@Body() dto: LoginDto): Promise<LoginRespuestaDto> {
    return this.authService.login(dto);
  }
}
