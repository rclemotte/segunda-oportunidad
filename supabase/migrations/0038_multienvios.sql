-- Pasamanos · Multienvíos, aliado de envíos a todo el país
-- Ejecutar en Supabase: SQL Editor > New query > pegar y "Run". Se puede correr más de una vez.
--
-- Qué hace:
--   1. La "Transportadora" pasa a ser Multienvíos, con dos opciones en el checkout:
--        multienvios_domicilio → se lo llevan al comprador a su casa
--        multienvios_sucursal  → el comprador lo retira en una sucursal de Multienvíos
--      Precio: Gs. 30.000 por paquete (por vendedor). Se cambia desde Admin → Envíos
--      (tabla tarifas_envio, columna precio_gs).
--   2. Tabla sucursales_envio con los 75 puntos de atención de Multienvíos
--      (copiados de multienvios.com.py/sucursales el 04/12/2026; se editan desde el Table Editor).
--   3. pedidos.guia_estado: en qué etapa está la guía de Multienvíos
--      (admitida → en tránsito → en sucursal de destino → entregada). Lo carga Logística.
--
--   4. Datos que Multienvíos necesita, pedidos al comprador en el checkout y guardados en
--      compras.direccion: recibe_nombre, recibe_ci, recibe_telefono (quién recibe o retira) y,
--      para la entrega a domicilio, ubicacion (link de Google Maps). Solo los ven el comprador,
--      el admin y Logística (los vendedores no leen compras).
--   5. Dirección de retiro de cada vendedor (vendedores_privado.direccion_retiro, referencia
--      y ubicación en el mapa). La carga el vendedor en "Mis datos"; Logística la ve y va en
--      el mensaje de retiro a Multienvíos.
--
-- No toca crear_compra: la sucursal y los datos de quien recibe viajan dentro de
-- compras.direccion y un trigger los valida y completa.

-- ─────────────────────────────────────────────────────────────
-- Formas de envío
-- ─────────────────────────────────────────────────────────────
-- aliado: empresa que hace el envío (para mostrar su marca y sus contactos).
-- requiere_sucursal: el comprador elige una sucursal de retiro en vez de una dirección.
alter table public.tarifas_envio add column if not exists aliado text;
alter table public.tarifas_envio add column if not exists requiere_sucursal boolean not null default false;

insert into public.tarifas_envio (codigo, nombre, descripcion, precio_gs, activo, orden, precio_variable, mismo_departamento, aliado, requiere_sucursal)
select x.codigo, x.nombre, x.descripcion, 30000, true, x.orden, false, false, 'multienvios', x.requiere_sucursal
from (values
  ('multienvios_domicilio', 'Multienvíos a domicilio', 'Te lo llevamos a tu casa, en todo el país', 3, false),
  ('multienvios_sucursal', 'Multienvíos · retiro en sucursal', 'Lo retirás en una de sus 75 sucursales en todo el país', 4, true)
) as x(codigo, nombre, descripcion, orden, requiere_sucursal)
on conflict (codigo) do update set
  nombre = excluded.nombre, descripcion = excluded.descripcion, orden = excluded.orden,
  aliado = excluded.aliado, requiere_sucursal = excluded.requiere_sucursal;
-- (si se corre de nuevo, no pisa el precio ni el activo que se hayan cambiado desde el admin)

-- Si ya estaban cargadas con el precio de ejemplo (Gs. 20.000), pasan a Gs. 30.000
update public.tarifas_envio set precio_gs = 30000
where codigo in ('multienvios_domicilio', 'multienvios_sucursal') and precio_gs = 20000;

-- La transportadora genérica queda apagada (no se borra: hay pedidos que la usan)
update public.tarifas_envio set activo = false where codigo = 'transportadora';

-- ─────────────────────────────────────────────────────────────
-- Dirección de retiro del vendedor (privada: el vendedor, admin y Logística)
-- ─────────────────────────────────────────────────────────────
alter table public.vendedores_privado add column if not exists direccion_retiro text not null default '';
alter table public.vendedores_privado add column if not exists referencia_retiro text not null default '';
alter table public.vendedores_privado add column if not exists ubicacion_retiro text not null default '';
alter table public.vendedores_privado drop constraint if exists vendedores_privado_ubicacion_retiro_check;
alter table public.vendedores_privado add constraint vendedores_privado_ubicacion_retiro_check
  check (ubicacion_retiro = '' or ubicacion_retiro ~* '^https?://');

-- ─────────────────────────────────────────────────────────────
-- Sucursales de Multienvíos
-- ─────────────────────────────────────────────────────────────
create table if not exists public.sucursales_envio (
  id text primary key,
  aliado text not null default 'multienvios',
  nombre text not null,
  ciudad text not null,
  departamento text not null,
  region text not null,
  direccion text not null default '',
  telefono text,
  activo boolean not null default true,
  orden int not null default 0
);

alter table public.sucursales_envio enable row level security;
drop policy if exists sucursales_envio_ver on public.sucursales_envio;
create policy sucursales_envio_ver on public.sucursales_envio for select using (true);
drop policy if exists sucursales_envio_admin on public.sucursales_envio;
create policy sucursales_envio_admin on public.sucursales_envio for all using (public.es_admin()) with check (public.es_admin());
grant select on public.sucursales_envio to anon, authenticated;
grant insert, update, delete on public.sucursales_envio to authenticated;

insert into public.sucursales_envio (id, nombre, ciudad, departamento, region, direccion, telefono, orden) values
  -- Asunción
  ('me-asu-casa-central', 'Casa Central', 'Asunción', 'Asunción', 'Asunción', 'Lapacho 655 entre Concepción y Paso de Patria, barrio Hipódromo', '0972 719 000', 1),
  ('me-asu-terminal', 'Terminal', 'Asunción', 'Asunción', 'Asunción', 'Avda. Fernando de la Mora c/ Taruma, barrio Nazareth, zona La Bomba', '0984 143 722', 2),
  ('me-asu-mercado-4', 'Mercado 4', 'Asunción', 'Asunción', 'Asunción', 'Teodoro S. Mongelos e/ Gral. Aquino, barrio Ciudad Nueva, zona Mercado 4', '0972 359 254', 3),
  ('me-asu-mercado-4-angel', 'Mercado 4 Ángel', 'Asunción', 'Asunción', 'Asunción', 'Ana Díaz esq. Avda. Pozo Favorito, barrio Ciudad Nueva, zona Mercado 4', '0992 416 555', 4),
  -- Gran Asunción
  ('me-aregua', 'Areguá', 'Areguá', 'Central', 'Gran Asunción', 'PY Ruta 02, barrio Unión Guaraní', '0976 998 460', 10),
  ('me-capiata-express', 'Capiatá Express', 'Capiatá', 'Central', 'Gran Asunción', 'PY Ruta 02 esq. Avda. Mcal. F. S. López, barrio Candelaria', '0991 525 079', 11),
  ('me-capiata-ruta-1', 'Capiatá Ruta 1', 'Capiatá', 'Central', 'Gran Asunción', 'Coronel Panchito López entre Olimpia y PY Ruta Departamental 27, barrio Posta Ybycuá', '0982 783 496', 12),
  ('me-capiata-simja', 'Capiatá Simja', 'Capiatá', 'Central', 'Gran Asunción', 'Calle 2 de Febrero, barrio Candelaria', '0981 158 295', 13),
  ('me-itaugua', 'Itauguá', 'Itauguá', 'Central', 'Gran Asunción', 'Tte. Esteban Martínez 771, barrio San Roque', '0982 713 869', 14),
  ('me-ita', 'Itá', 'Itá', 'Central', 'Gran Asunción', 'Ind. Nacional y Pte. Franco, barrio Centro', '0991 915 121', 15),
  ('me-lambare', 'Lambaré', 'Lambaré', 'Central', 'Gran Asunción', 'Augusto Roa Bastos 622 c/ San Marcos, barrio Santa Lucía', '0974 161 100', 16),
  ('me-limpio', 'Limpio', 'Limpio', 'Central', 'Gran Asunción', 'Capitán Medina entre R. Benítez y Mcal. Estigarribia, barrio Centro', '0976 305 665', 17),
  ('me-luque-agencia', 'Luque (agencia)', 'Luque', 'Central', 'Gran Asunción', 'Luis Alberto de Herrera c/ Pedro Juan Caballero, barrio Centro', '0976 998 472', 18),
  ('me-luque-aguirre', 'Luque Aguirre', 'Luque', 'Central', 'Gran Asunción', 'Luis A. de Herrera, barrio Cuarto Barrio', '0974 602 650', 19),
  ('me-san-antonio', 'San Antonio', 'San Antonio', 'Central', 'Gran Asunción', 'Cadete Boquerón c/ Soldado Desconocido, barrio Naranjaty', '0983 894 722', 20),
  ('me-san-lorenzo-aguirre', 'San Lorenzo Aguirre', 'San Lorenzo', 'Central', 'Gran Asunción', 'Mcal. Estigarribia c/ Pedro Rizo, barrio Fátima', '0986 815 442', 21),
  ('me-san-lorenzo-andrea', 'San Lorenzo Andrea N.', 'San Lorenzo', 'Central', 'Gran Asunción', 'Pedro Rizo esq. 10 de Agosto, barrio Fátima', '0991 518 555', 22),
  ('me-san-lorenzo-achucarro', 'San Lorenzo Juan Achucarro', 'San Lorenzo', 'Central', 'Gran Asunción', 'Mariscal Estigarribia c/ Saturio Ríos, barrio San Blas', '0983 191 837', 23),
  ('me-villa-hayes', 'Villa Hayes', 'Villa Hayes', 'Presidente Hayes', 'Gran Asunción', 'Mcal. Francisco Solano López e/ Juan Bautista Alberti y Fortín Toledo, barrio Golondrina', '0982 696 187', 24),
  ('me-ypacarai', 'Ypacaraí', 'Ypacaraí', 'Central', 'Gran Asunción', 'C. Yegros c/ ruta PY02, barrio Centro', '0995 387 727', 25),
  ('me-nemby', 'Ñemby', 'Ñemby', 'Central', 'Gran Asunción', 'Acceso Sur casi 29 de Septiembre, barrio Mbocajatay', '0982 372 502', 26),
  -- Cordillera y Paraguarí
  ('me-caapucu', 'Caapucú', 'Caapucú', 'Paraguarí', 'Cordillera y Paraguarí', 'PY Ruta 1 Km 142, barrio San Salvador', '0971 926 157', 30),
  ('me-carapegua', 'Carapeguá', 'Carapeguá', 'Paraguarí', 'Cordillera y Paraguarí', 'PY Ruta 01 Rotonda, PY Ruta 18, barrio Virgen del Carmen', '0971 382 039', 31),
  ('me-eusebio-ayala', 'Eusebio Ayala', 'Eusebio Ayala', 'Cordillera', 'Cordillera y Paraguarí', 'PY Ruta 02, barrio Las Indias', '0982 837 918', 32),
  ('me-itacurubi', 'Itacurubí de la Cordillera', 'Itacurubí de la Cordillera', 'Cordillera', 'Cordillera y Paraguarí', 'C. Corta e/ Daniel García y Capitán Aguilera, barrio San Carlos', '0971 686 679', 33),
  ('me-paraguari', 'Paraguarí', 'Paraguarí', 'Paraguarí', 'Cordillera y Paraguarí', 'Tte. 1ro Derlis Cáceres c/ Gral. Díaz, barrio Centro', '0976 111 331', 34),
  ('me-quiindy', 'Quiindy', 'Quiindy', 'Paraguarí', 'Cordillera y Paraguarí', 'PY Ruta 1, barrio Central', '0986 772 152', 35),
  ('me-caacupe', 'Ramal Caacupé', 'Caacupé', 'Cordillera', 'Cordillera y Paraguarí', 'Potrero Tape Tuja, barrio Seminario', '0992 335 384', 36),
  ('me-yaguaron', 'Yaguarón', 'Yaguarón', 'Paraguarí', 'Cordillera y Paraguarí', 'Avda. Yaguarón 581, barrio Santa Librada', '0992 497 727', 37),
  ('me-ybycui', 'Ybycuí', 'Ybycuí', 'Paraguarí', 'Cordillera y Paraguarí', '', '0994 212 483', 38),
  -- Centro (Caaguazú y Guairá)
  ('me-caaguazu', 'Caaguazú', 'Caaguazú', 'Caaguazú', 'Centro', 'Cerro Corá e/ Gral. B. Caballero y Cnel. Manuel A. Godoy, barrio San Roque', '0974 697 556', 40),
  ('me-campo-9', 'Campo 9', 'Dr. Juan Eulogio Estigarribia', 'Caaguazú', 'Centro', '15 de Agosto e/ Raúl Peña, barrio Santa Librada', '0971 482 620', 41),
  ('me-coronel-oviedo', 'Coronel Oviedo', 'Coronel Oviedo', 'Caaguazú', 'Centro', 'Dr. Montanaro c/ PY Ruta 02, barrio San Isidro', '0974 697 559', 42),
  ('me-jd-ocampos', 'José Domingo Ocampos', 'José Domingo Ocampos', 'Caaguazú', 'Centro', 'PY Ruta 02 Km 242,5, barrio La Virginia', '0972 890 072', 43),
  ('me-pastoreo', 'Pastoreo', 'Dr. Juan Manuel Frutos', 'Caaguazú', 'Centro', 'Calle Héctor Soto, barrio San Luis', '0985 439 927', 44),
  ('me-sj-arroyos', 'San José de los Arroyos', 'San José de los Arroyos', 'Caaguazú', 'Centro', 'Pedro Melo de Portugal, barrio San Antonio', '0982 073 449', 45),
  ('me-villarrica', 'Villarrica', 'Villarrica', 'Guairá', 'Centro', 'Cnel. Giménez esq. Dr. Bottrel, barrio Yvaroty', '0974 697 566', 46),
  -- Este (Alto Paraná)
  ('me-cde-sucursal', 'Ciudad del Este (sucursal)', 'Ciudad del Este', 'Alto Paraná', 'Este', 'Barrio La Blanca', '0981 743 231', 50),
  ('me-cde-centro', 'CDE Centro', 'Ciudad del Este', 'Alto Paraná', 'Este', 'Avda. Camilo Recalde 405, barrio Microcentro', '0974 697 546', 51),
  ('me-cde-mercado', 'CDE Mercado', 'Ciudad del Este', 'Alto Paraná', 'Este', 'Listo Valois esq. Avda. Choferes del Chaco, barrio Gral. Bernardino Caballero', '0981 210 479', 52),
  ('me-cde-tape-tuja', 'CDE Tape Tuja', 'Ciudad del Este', 'Alto Paraná', 'Este', 'Km 7, barrio Don Bosco', '0985 203 237', 53),
  ('me-hernandarias', 'Hernandarias', 'Hernandarias', 'Alto Paraná', 'Este', 'Avda. Juan E. O''Leary c/ PY07, barrio San Antonio', '0983 605 354', 54),
  ('me-juan-e-oleary', 'Juan E. O''Leary', 'Juan E. O''Leary', 'Alto Paraná', 'Este', 'Dentro de la Terminal, barrio Centro', '0975 414 365', 55),
  ('me-jl-mallorquin', 'Juan León Mallorquín', 'Juan León Mallorquín', 'Alto Paraná', 'Este', 'PY Ruta 02, calle Tuyutí, barrio Santa Rosa', '0982 267 144', 56),
  ('me-km-30', 'Km 30 (Yguazú)', 'Minga Guazú', 'Alto Paraná', 'Este', 'La Florencia Fracción CL 30', '0983 304 316', 57),
  ('me-pdte-franco', 'Presidente Franco', 'Presidente Franco', 'Alto Paraná', 'Este', 'Av. Mariscal López, barrio San Pablo', '0975 860 439', 58),
  ('me-santa-rita', 'Santa Rita', 'Santa Rita', 'Alto Paraná', 'Este', 'Calle de servicio de la Ruta 6 (tramo sur) 508, barrio Centro', '0985 180 214', 59),
  ('me-tavapy', 'Tavapy', 'Tavapy', 'Alto Paraná', 'Este', 'Dr. Juan León Mallorquín, barrio San Antonio', '0986 439 440', 60),
  -- Sur (Itapúa, Misiones y Ñeembucú)
  ('me-ayolas', 'Ayolas', 'Ayolas', 'Misiones', 'Sur', 'Sobre la Super Carretera, barrio San José Obrero', null, 70),
  ('me-colonias-unidas', 'Colonias Unidas', 'Obligado', 'Itapúa', 'Sur', 'Pirizal, barrio Centro', '0981 742 889', 71),
  ('me-coronel-bogado', 'Coronel Bogado', 'Coronel Bogado', 'Itapúa', 'Sur', 'PY Ruta 01 casi Mcal. Estigarribia, barrio Santa Rosa', '0985 787 161', 72),
  ('me-edelira', 'Edelira Km 28', 'Edelira', 'Itapúa', 'Sur', 'Ruta PY 06 e/ Acceso a Edelira 28', '0985 725 428', 73),
  ('me-encarnacion-sucursal', 'Encarnación (sucursal)', 'Encarnación', 'Itapúa', 'Sur', 'Ángel Ramón Samudio, barrio Padre Bolik', '0981 742 668', 74),
  ('me-encarnacion-agencia', 'Encarnación (agencia)', 'Encarnación', 'Itapúa', 'Sur', 'Lomas Valentinas entre Dr. Roque Bojanovich y Posadas, barrio Bernardino Caballero', '0994 851 749', 75),
  ('me-general-delgado', 'General Delgado', 'General Delgado', 'Itapúa', 'Sur', 'PY Ruta Q, barrio Jazmín', '0985 328 939', 76),
  ('me-maria-auxiliadora', 'María Auxiliadora', 'María Auxiliadora', 'Itapúa', 'Sur', 'Tajy c/ Independencia Nacional, barrio Centro', '0985 606 796', 77),
  ('me-pilar', 'Pilar', 'Pilar', 'Ñeembucú', 'Sur', 'Sargento Azzarini, barrio Obrero', '0974 697 542', 78),
  ('me-san-ignacio', 'San Ignacio', 'San Ignacio', 'Misiones', 'Sur', 'Tujuti e/ Cerro Corá e Iturbe, barrio San Roque', '0973 136 221', 79),
  ('me-sj-bautista', 'San Juan Bautista', 'San Juan Bautista', 'Misiones', 'Sur', 'Víctor Z. Romero, barrio 24 de Junio', '0972 336 439', 80),
  ('me-san-miguel', 'San Miguel', 'San Miguel', 'Misiones', 'Sur', 'Ruta 1 Mcal. López Km 178 c/ Curupayty, barrio Don Laureano Romero', '0981 295 959', 81),
  ('me-san-patricio', 'San Patricio', 'San Patricio', 'Misiones', 'Sur', '14 de Mayo entre Dr. Francia y Eduardo Castillo, barrio Sagrada Familia', '0973 657 088', 82),
  ('me-santa-rosa-misiones', 'Santa Rosa (Misiones)', 'Santa Rosa', 'Misiones', 'Sur', 'PY Ruta 01 Km 247, barrio Cristo Rey', '0985 718 142', 83),
  ('me-villa-florida', 'Villa Florida', 'Villa Florida', 'Misiones', 'Sur', 'PY Ruta 01 entre Feliciano Orué y 8 de Diciembre, barrio Centro', '0962 355 875', 84),
  -- Norte y Chaco (San Pedro, Concepción, Amambay)
  ('me-25-diciembre', '25 de Diciembre', '25 de Diciembre', 'San Pedro', 'Norte', 'Sobre PY Ruta 03, barrio Centro', '0975 312 094', 90),
  ('me-azotey', 'Azotey', 'Azotey', 'Concepción', 'Norte', 'PY08, barrio Virgen de Fátima', null, 91),
  ('me-san-pedro', 'Barrio San Pedro', 'San Pedro del Ycuamandiyú', 'San Pedro', 'Norte', 'Calle San Rafael, barrio San Pedro', '0981 533 352', 92),
  ('me-calle-6000', 'Calle 6000', 'Santaní', 'San Pedro', 'Norte', 'PY Ruta 08, barrio Niño Jesús', '0975 318 082', 93),
  ('me-concepcion', 'Concepción (sucursal)', 'Concepción', 'Concepción', 'Norte', 'Barrio Itacurubí', '0973 390 000', 94),
  ('me-guayaibi', 'Guayaibí', 'Guayaibí', 'San Pedro', 'Norte', 'Calle Amistad', '0985 550 820', 95),
  ('me-horqueta', 'Horqueta', 'Horqueta', 'Concepción', 'Norte', 'Mcal. José Félix Estigarribia e/ Curupayty y Avda. Mcal. F. S. López, barrio Las Mercedes', '0971 840 297', 96),
  ('me-liberacion', 'Liberación', 'Liberación', 'San Pedro', 'Norte', 'PY Ruta 08 Km 283, barrio Santo Domingo', '0981 143 951', 97),
  ('me-pjc', 'Pedro Juan Caballero (sucursal)', 'Pedro Juan Caballero', 'Amambay', 'Norte', 'Barrio San Blas', '0973 370 000', 98),
  ('me-santa-rosa-aguaray', 'Santa Rosa del Aguaray', 'Santa Rosa del Aguaray', 'San Pedro', 'Norte', 'PY Ruta 8 Blas Garay Km 325, barrio San José', '0976 472 928', 99),
  ('me-santani', 'Santaní', 'Santaní', 'San Pedro', 'Norte', 'Calle Nanawa y Mauro José Troche, barrio Monte Alto', '0974 701 476', 100),
  ('me-yby-yau', 'Yby Yaú', 'Yby Yaú', 'Concepción', 'Norte', 'Cerro Corá y Acosta Ñu, barrio San Juan', '0971 727 622', 101)
on conflict (id) do nothing;

-- ─────────────────────────────────────────────────────────────
-- Compra por Multienvíos: valida los datos de quien recibe y la sucursal o la ubicación
-- ─────────────────────────────────────────────────────────────
create or replace function public.compras_sucursal_envio()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_t public.tarifas_envio%rowtype;
  v_s public.sucursales_envio%rowtype;
  v_d jsonb := coalesce(new.direccion, '{}'::jsonb);
  v_ci text := regexp_replace(coalesce(new.direccion ->> 'recibe_ci', ''), '\D', '', 'g');
begin
  select * into v_t from public.tarifas_envio where codigo = new.metodo_envio;
  if coalesce(v_t.aliado, '') <> 'multienvios' then
    return new;
  end if;

  if coalesce(trim(v_d ->> 'recibe_nombre'), '') = '' then
    raise exception 'Falta el nombre de quien recibe el paquete';
  end if;
  if v_ci !~ '^\d{5,9}$' then
    raise exception 'Falta la cédula de quien recibe el paquete';
  end if;
  if length(regexp_replace(coalesce(v_d ->> 'recibe_telefono', ''), '\D', '', 'g')) < 9 then
    raise exception 'Falta el celular de quien recibe el paquete';
  end if;
  v_d := v_d || jsonb_build_object('recibe_ci', v_ci, 'recibe_nombre', left(trim(v_d ->> 'recibe_nombre'), 120));

  if not v_t.requiere_sucursal then
    if coalesce(v_d ->> 'ubicacion', '') !~* '^https?://' then
      raise exception 'Marcá tu ubicación en el mapa (o pegá un link de Google Maps)';
    end if;
    new.direccion := v_d || jsonb_build_object('ubicacion', left(v_d ->> 'ubicacion', 500));
    return new;
  end if;

  select * into v_s from public.sucursales_envio
  where id = coalesce(new.direccion ->> 'sucursal_id', '') and activo;
  if v_s.id is null then
    raise exception 'Elegí la sucursal donde vas a retirar tu compra';
  end if;

  new.direccion := v_d || jsonb_build_object(
    'sucursal_id', v_s.id,
    'sucursal', v_s.nombre,
    'sucursal_direccion', v_s.direccion,
    'sucursal_telefono', coalesce(v_s.telefono, ''),
    'ciudad', v_s.ciudad,
    'departamento', v_s.departamento
  );
  return new;
end;
$$;

drop trigger if exists compras_sucursal_envio on public.compras;
create trigger compras_sucursal_envio
  before insert on public.compras
  for each row execute function public.compras_sucursal_envio();

-- ─────────────────────────────────────────────────────────────
-- Etapa de la guía de Multienvíos (la carga Logística cuando el pedido está en camino)
-- ─────────────────────────────────────────────────────────────
alter table public.pedidos add column if not exists guia_estado text;
alter table public.pedidos drop constraint if exists pedidos_guia_estado_check;
alter table public.pedidos add constraint pedidos_guia_estado_check
  check (guia_estado is null or guia_estado in ('admitida', 'en_transito', 'en_sucursal_destino', 'entregada'));

create or replace function public.actualizar_guia(p_pedido uuid, p_estado text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_logistica() then raise exception 'Solo el equipo de logística'; end if;
  if p_estado not in ('admitida', 'en_transito', 'en_sucursal_destino', 'entregada') then
    raise exception 'Etapa de guía no válida';
  end if;
  update public.pedidos set guia_estado = p_estado
  where id = p_pedido and estado = 'en_camino';
  if not found then raise exception 'El pedido no está en camino'; end if;
end;
$$;

-- Al generar el envío por Multienvíos, la guía arranca como "admitida"
create or replace function public.pedidos_guia_inicial()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.estado = 'en_camino' and old.estado is distinct from 'en_camino' and new.guia_estado is null
     and exists (select 1 from public.tarifas_envio where codigo = new.metodo_envio and aliado = 'multienvios') then
    new.guia_estado := 'admitida';
  end if;
  return new;
end;
$$;

drop trigger if exists pedidos_guia_inicial on public.pedidos;
create trigger pedidos_guia_inicial
  before update of estado on public.pedidos
  for each row execute function public.pedidos_guia_inicial();

-- Bandeja de Logística: igual que 0037, con la etapa de la guía
create or replace function public.pedidos_logistica(p_estados text[])
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.es_logistica() then raise exception 'Solo el equipo de logística'; end if;

  return coalesce((
    select jsonb_agg(fila order by (fila ->> 'estado_desde'))
    from (
      select jsonb_build_object(
        'id', p.id,
        'estado', p.estado,
        'estado_desde', p.estado_desde,
        'metodo_envio', p.metodo_envio,
        'envio_gs', p.envio_gs,
        'subtotal_gs', p.subtotal_gs,
        'guia', p.guia,
        'guia_estado', p.guia_estado,
        'horario_vendedor', p.horario_vendedor,
        'horario_comprador', p.horario_comprador,
        'costo_envio_informado_gs', p.costo_envio_informado_gs,
        'nota_logistica', p.nota_logistica,
        'creado_en', p.creado_en,
        'entregado_en', p.entregado_en,
        'compra_id', c.id,
        'compra_numero', c.numero,
        'comprador_nombre', c.nombre_contacto,
        'comprador_telefono', c.telefono,
        'direccion', c.direccion,
        'vendedor_id', p.vendedor_id,
        'vendedor_alias', v.alias,
        'vendedor_ciudad', v.ciudad,
        'vendedor_departamento', v.departamento,
        'vendedor_nombre', vp.nombre_completo,
        'vendedor_whatsapp', vp.whatsapp,
        'vendedor_direccion', vp.direccion_retiro,
        'vendedor_referencia', vp.referencia_retiro,
        'vendedor_ubicacion', vp.ubicacion_retiro,
        'vendedor_elegible', public.ent_vendedor_elegible(p.vendedor_id),
        'entrega', (select to_jsonb(e) from public.entregas e where e.pedido_id = p.id),
        'codigo_intentos', (select k.intentos_fallidos from public.pedido_codigos k where k.pedido_id = p.id),
        'eventos', (
          select coalesce(jsonb_agg(jsonb_build_object('creado_en', ev.creado_en, 'actor_rol', ev.actor_rol, 'tipo', ev.tipo, 'detalle', ev.detalle) order by ev.creado_en), '[]'::jsonb)
          from public.entrega_eventos ev where ev.pedido_id = p.id
        ),
        'items', (
          select coalesce(jsonb_agg(jsonb_build_object('titulo', i.titulo, 'talle', i.talle, 'foto', i.foto, 'precio_gs', i.precio_gs)), '[]'::jsonb)
          from public.pedido_items i where i.pedido_id = p.id
        )
      ) as fila
      from public.pedidos p
      join public.compras c on c.id = p.compra_id
      join public.vendedores v on v.perfil_id = p.vendedor_id
      left join public.vendedores_privado vp on vp.perfil_id = p.vendedor_id
      where p.estado = any (p_estados)
      order by p.estado_desde desc
      limit 200
    ) t
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.actualizar_guia(uuid, text) from public, anon;
revoke execute on function public.pedidos_logistica(text[]) from public, anon;
grant execute on function public.actualizar_guia(uuid, text) to authenticated;
grant execute on function public.pedidos_logistica(text[]) to authenticated;
