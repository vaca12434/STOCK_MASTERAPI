
import {
  Column,
  Entity,
  PrimaryGeneratedColumn,
  Index,
} from 'typeorm';
import { Rol } from './rol.enum';

@Entity({ name: 'usuarios' })
@Index('UQ_usuarios_un_admin', ['adminUnico'], { unique: true })
export class Usuario {
  @PrimaryGeneratedColumn({ name: 'id', type: 'int', unsigned: true })
  id!: number;

  @Column({ name: 'correo', type: 'varchar', length: 254, unique: true })
  correo!: string;

  @Column({ name: 'contrasena_hash', type: 'varchar', length: 60 })
  contrasenaHash!: string;

  @Column({
    name: 'rol',
    type: 'enum',
    enum: Rol,
    default: Rol.CONSULTOR,
  })
  rol!: Rol;

  @Column({
    name: 'admin_unico',
    type: 'tinyint',
    nullable: true,
    asExpression: "CASE WHEN `rol` = 'ADMIN' THEN 1 ELSE NULL END",
    generatedType: 'VIRTUAL',
  })
  adminUnico?: number | null;
}
