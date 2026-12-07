-- Produktdatablad: vekt, ytre mål og øvrige data per produkt.
--
-- Vises på nettsiden (vekttabellen for leiderne og databladet for hvert
-- skap) og redigeres av de ansatte i /admin/datablad. Et tomt felt betyr at
-- tallet ikke er klart; nettsiden viser da «kommer snart».
--
-- Skrives gjennom products_manage (ansatte) og leses som resten av
-- produktet (anon ser aktive produkter). Ingen nye tabeller eller relasjoner,
-- så eksisterende oppslag mot products påvirkes ikke.

alter table public.products
  add column weight_kg numeric(6,1)
    constraint products_weight_kg_positive check (weight_kg is null or weight_kg > 0),
  add column height_mm integer
    constraint products_height_mm_range check (height_mm is null or height_mm between 1 and 50000),
  add column width_mm integer
    constraint products_width_mm_range check (width_mm is null or width_mm between 1 and 50000),
  add column depth_mm integer
    constraint products_depth_mm_range check (depth_mm is null or depth_mm between 1 and 50000),
  add column specs jsonb not null default '[]'::jsonb
    constraint products_specs_shape check (
      jsonb_typeof(specs) = 'array'
      and jsonb_array_length(specs) <= 30
      and pg_column_size(specs) <= 16384
    );

comment on column public.products.weight_kg is
  'Vekt i kg. For leidere: hele leideren i denne lengden. Tom = ikke klar.';
comment on column public.products.height_mm is
  'Ytre høyde i mm. Tom = ikke klar.';
comment on column public.products.width_mm is
  'Ytre bredde i mm. Tom = ikke klar.';
comment on column public.products.depth_mm is
  'Ytre dybde i mm. Tom = ikke klar.';
comment on column public.products.specs is
  'Øvrige data i databladet, i rekkefølge: [{label, value, label_en?, value_en?}]. Formen sjekkes i appen.';
