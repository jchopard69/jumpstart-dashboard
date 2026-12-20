create table public.tenant_modules (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  module_key text not null,
  enabled boolean not null default false,
  plan_tier text not null default 'standard',
  updated_at timestamptz not null default now(),
  primary key (tenant_id, module_key)
);

create table public.sponsors (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  aliases text[] not null default '{}',
  hashtags text[] not null default '{}',
  target_posts int,
  target_impressions bigint,
  cpm_eur numeric(10,2) not null default 12.00,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id)
);

-- Les deux clés composites empêchent toute association entre espaces.
create unique index social_posts_tenant_id_id on public.social_posts (tenant_id, id);
create table public.sponsor_exposures (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  sponsor_id uuid not null,
  social_post_id uuid not null,
  detection_source text not null check (detection_source in ('mention_tag','logo_vision','manual')),
  confidence numeric(4,3) not null default 1.000,
  impressions_attributed bigint not null default 0,
  engagements_attributed bigint not null default 0,
  emv_eur numeric(12,2) not null default 0,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, sponsor_id) references public.sponsors(tenant_id, id) on delete cascade,
  foreign key (tenant_id, social_post_id) references public.social_posts(tenant_id, id) on delete cascade,
  unique (sponsor_id, social_post_id, detection_source)
);
create index sponsor_exposures_post on public.sponsor_exposures (tenant_id, social_post_id);

alter table public.tenant_modules enable row level security;
alter table public.sponsors enable row level security;
alter table public.sponsor_exposures enable row level security;

create policy modules_read on public.tenant_modules for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_agency_admin());
create policy modules_admin on public.tenant_modules for all to authenticated
  using (public.is_agency_admin()) with check (public.is_agency_admin());
create policy sponsors_members on public.sponsors for all to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_agency_admin())
  with check (public.is_tenant_member(tenant_id) or public.is_agency_admin());
create policy exposures_read on public.sponsor_exposures for select to authenticated
  using (public.is_tenant_member(tenant_id) or public.is_agency_admin());
