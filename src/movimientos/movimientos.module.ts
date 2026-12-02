import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { RolesGuard } from '../auth/roles.guard';
import { Movimiento } from '../entidades/movimiento.entity';
import { MovimientosController } from './movimientos.controller';
import { MovimientosGateway } from './movimientos.gateway';
import { MovimientosService } from './movimientos.service';

@Module({
  imports: [AuthModule, TypeOrmModule.forFeature([Movimiento])],
  controllers: [MovimientosController],
  providers: [MovimientosService, MovimientosGateway, RolesGuard],
})
export class MovimientosModule {}
