-- Interpreter Pro: informes técnicos opcionales y anónimos (Ajustes → Privacidad y datos).
-- Aplicada en el proyecto de Supabase «PolKent Projects» (rfgkoqkvkixdqcitxqef) el 2026-12-21.
-- La aplicación solo puede AÑADIR informes con la clave publicable: no puede leerlos, cambiarlos ni borrarlos.

create table if not exists public.informes (
  id uuid primary key,
  recibido timestamptz not null default now(),
  version text not null check (char_length(version) <= 40),
  tipo text not null check (tipo in ('sesion', 'error')),
  informe jsonb not null check (pg_column_size(informe) <= 16000)
);

alter table public.informes enable row level security;
revoke all on table public.informes from anon, authenticated;
grant insert (id, version, tipo, informe) on table public.informes to anon;
drop policy if exists "La aplicacion puede enviar informes" on public.informes;
create policy "La aplicacion puede enviar informes" on public.informes
  for insert to anon with check (true);

-- Vista para leer los informes cómodamente en Table Editor (solo usted la ve).
create or replace view public.informes_resumen with (security_invoker = true) as
select
  recibido, version, tipo,
  informe->'equipo'->>'sistema'                         as sistema,
  informe->'equipo'->>'navegador'                       as navegador,
  informe->'equipo'->>'modelo_indicado'                 as modelo_equipo,
  informe->'equipo'->>'nucleos'                         as nucleos,
  informe->'equipo'->>'memoria_gb'                      as memoria_gb,
  informe->'equipo'->>'grafica'                         as grafica,
  informe->'configuracion'->>'perfil'                   as perfil,
  informe->'configuracion'->>'fuente'                   as fuente,
  informe->'carga'->>'segundos'                         as carga_s,
  informe->'carga'->>'descargado_mb'                    as descargado_mb,
  informe->'sesion'->>'minutos'                         as minutos,
  informe->'sesion'->'respuesta_ms'->>'mediana'         as respuesta_mediana_ms,
  informe->'sesion'->'respuesta_ms'->>'p90'             as respuesta_p90_ms,
  informe->'sesion'->'tarjeta_grafica'->>'estado'       as tarjeta_grafica,
  coalesce(informe->'error'->>'detalle', '')            as error
from public.informes
order by recibido desc;
revoke all on table public.informes_resumen from anon, authenticated;
