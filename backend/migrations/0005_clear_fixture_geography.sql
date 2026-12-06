-- Remove the illustrative geography rows seeded in 0003.
-- Complete national INEC data is loaded separately via scripts/import-geography.mjs
-- (local D1 only). Do not treat migration seeds as the national register.

UPDATE users
SET
  state_id = NULL,
  lga_id = NULL,
  ward_id = NULL,
  polling_unit_id = NULL
WHERE state_id IN (
  'st-fct', 'st-nig', 'st-bau', 'st-bor', 'st-kan',
  'st-kad', 'st-enu', 'st-riv', 'st-lag', 'st-oyo'
)
OR lga_id LIKE 'lga-%'
OR ward_id LIKE 'wrd-%'
OR polling_unit_id LIKE 'pu-%';

DELETE FROM geo_polling_units
WHERE id IN (
  'pu-001', 'pu-002', 'pu-003', 'pu-004', 'pu-101',
  'pu-102', 'pu-z01', 'pu-fct1', 'pu-ike1'
);

DELETE FROM geo_wards
WHERE id IN (
  'wrd-04', 'wrd-01', 'wrd-02', 'wrd-g1',
  'wrd-g2', 'wrd-z1', 'wrd-amc', 'wrd-ike1'
);

DELETE FROM geo_lgas
WHERE id IN (
  'lga-amc', 'lga-min', 'lga-kat', 'lga-gan', 'lga-dar',
  'lga-zak', 'lga-mmc', 'lga-nas', 'lga-fal', 'lga-kdn',
  'lga-ens', 'lga-phc', 'lga-ike', 'lga-eti', 'lga-iba'
);

DELETE FROM geo_states
WHERE id IN (
  'st-fct', 'st-nig', 'st-bau', 'st-bor', 'st-kan',
  'st-kad', 'st-enu', 'st-riv', 'st-lag', 'st-oyo'
);
