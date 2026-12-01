-- Esquema relacional PostgreSQL sugerido para SelloClub
-- Tablas: usuarios, negocios, tarjetas, clientes y sellos

CREATE TYPE user_role AS ENUM ('admin', 'negocio', 'cliente');
CREATE TYPE stamp_event_type AS ENUM ('stamp', 'redeem');

CREATE TABLE usuarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(200) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  nombre VARCHAR(120) NOT NULL,
  rol user_role NOT NULL DEFAULT 'cliente',
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE negocios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  nombre VARCHAR(100) NOT NULL,
  categoria VARCHAR(60) NOT NULL,
  logo_url TEXT,
  card_color VARCHAR(20) NOT NULL DEFAULT '#1C1917',
  text_color VARCHAR(20) NOT NULL DEFAULT '#FAF7F2',
  stamp_color VARCHAR(20) NOT NULL DEFAULT '#D97706',
  stamp_icon VARCHAR(30) NOT NULL DEFAULT 'coffee',
  total_sellos SMALLINT NOT NULL DEFAULT 8 CHECK (total_sellos BETWEEN 3 AND 20),
  recompensa_titulo VARCHAR(120) NOT NULL,
  mensualidad_mxn NUMERIC(10, 2) NOT NULL DEFAULT 799.00,
  plan_status VARCHAR(16) NOT NULL DEFAULT 'trial' CHECK (plan_status IN ('trial', 'paid')),
  trial_days SMALLINT NOT NULL DEFAULT 7,
  trial_starts_at TIMESTAMPTZ,
  trial_ends_at TIMESTAMPTZ,
  publicada BOOLEAN NOT NULL DEFAULT FALSE,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE clientes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID REFERENCES usuarios(id) ON DELETE SET NULL,
  nombre VARCHAR(100) NOT NULL,
  telefono VARCHAR(32) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (telefono)
);

CREATE TABLE tarjetas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  negocio_id UUID NOT NULL REFERENCES negocios(id) ON DELETE CASCADE,
  cliente_id UUID NOT NULL REFERENCES clientes(id) ON DELETE CASCADE,
  qr_token VARCHAR(128) UNIQUE NOT NULL,
  sellos_actuales SMALLINT NOT NULL DEFAULT 0 CHECK (sellos_actuales >= 0),
  sellos_requeridos SMALLINT NOT NULL DEFAULT 8,
  recompensas_canjeadas INTEGER NOT NULL DEFAULT 0,
  ultimo_sello_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (negocio_id, cliente_id)
);

CREATE TABLE sellos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tarjeta_id UUID NOT NULL REFERENCES tarjetas(id) ON DELETE CASCADE,
  negocio_id UUID NOT NULL REFERENCES negocios(id) ON DELETE CASCADE,
  tipo stamp_event_type NOT NULL DEFAULT 'stamp',
  otorgado_por UUID REFERENCES usuarios(id) ON DELETE SET NULL,
  dia_semana SMALLINT NOT NULL CHECK (dia_semana BETWEEN 0 AND 6),
  hora_dia SMALLINT NOT NULL CHECK (hora_dia BETWEEN 0 AND 23),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_tarjetas_negocio ON tarjetas(negocio_id);
CREATE INDEX idx_tarjetas_cliente ON tarjetas(cliente_id);
CREATE INDEX idx_sellos_negocio_horario ON sellos(negocio_id, dia_semana, hora_dia);
