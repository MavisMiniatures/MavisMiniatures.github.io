-- Mavis' Miniatures - Optional Seed Data (8 original miniatures)
-- Safe to run multiple times; skips entries whose name already exists.

insert into public.miniatures (
  name,
  owner,
  creature_type,
  size,
  subtitle,
  quantity,
  tags,
  notes,
  image_url
)
select
  v.name,
  v.owner,
  v.creature_type,
  v.size,
  v.subtitle,
  v.quantity,
  v.tags,
  v.notes,
  v.image_url
from (
  values
    (
      'Banana Warriors',
      'Mavis',
      'Monstrosity',
      'Medium',
      'Medium monstrosity (Banana)',
      1,
      array['flying', 'homebrew'],
      null,
      'https://lh3.googleusercontent.com/pw/AP1GczPI8_3I5dYopDoIIshDQa7qrR4sqHiTXF7e5FyRds6wVBuBrvO2bkwUCjhOk8clBJPI4oapa_vsol2FWkuKXWyBjTLA7_EezHcqoGfsT28LjgMybLmPxht4vcB-PHuSbPx74nFwQj3jeIF3bsWU-rgoCw=w981-h1308-s-no-gm?authuser=0'
    ),
    (
      'Druid Male 1',
      'Mavis',
      'Humanoid',
      'Medium',
      'Medium humanoid (Human)',
      1,
      array['druid', 'human', 'support'],
      null,
      'https://lh3.googleusercontent.com/pw/AP1GczOHPTxNE48PpLI9SMDNuYQcx2oa8C-7mndHl85liFANcs-h0sn6r5JUfA13w-8YBGRgODHSVNqMdtvM1bFq1SVAqa0zw9oKo1OegKlr0-XQZPCb0rG67L_qM9l54Bwwvmlt719JA5TJfvztxtrVOHprqw=w1672-h1254-s-no-gm?authuser=0'
    ),
    (
      'Giant Spider',
      'Mavis',
      'Beast',
      'Large',
      'Large beast',
      1,
      array['spider'],
      null,
      'https://lh3.googleusercontent.com/pw/AP1GczOqD6m5G0JcLfXMxWHsLbXDECnT9buLqApzEfnt9Qx2dVSa4JjpSkx84RptAy2VWn1ICFg_yuTU4cCAutNlvdHblLSCRjz3AUKMvTsk_KPZYtknngh-K7scP_AWLwVe1-huvBJC4IH1Z7tdIe2u6UPeHA=w1672-h1254-s-no-gm?authuser=0'
    ),
    (
      'Goblin',
      'Mavis',
      'Humanoid',
      'Small',
      'Small humanoid (goblinoid)',
      1,
      array['minion'],
      null,
      'https://www.dndbeyond.com/avatars/thumbnails/30783/955/1000/1000/638062024584880857.png'
    ),
    (
      'Kobold',
      'Mavis',
      'Humanoid',
      'Small',
      'Small humanoid (kobold)',
      1,
      array['minion'],
      null,
      'https://www.dndbeyond.com/avatars/thumbnails/30832/207/1000/1000/638063832924455756.png'
    ),
    (
      'Ranger Female 1',
      'Mavis',
      'Humanoid',
      'Medium',
      'Medium humanoid (Elf / Human)',
      1,
      array['elf', 'human', 'ranger', 'support'],
      null,
      'https://lh3.googleusercontent.com/pw/AP1GczN_qKAUTRpMUWjvNzJOvP-iFOxFoVuT30ZGW75vtjXW05PDAkVYvb9uGAKUNC672MFcTXYDzokjPr0kq_2MtJMEWH9XdL3lpQmdN1PdxJxz0MTXTio-Q8xsND0PXoZOUs4liWbhkgdAx5SFWZIXLhQ8bA=w1672-h1254-s-no-gm?authuser=0'
    ),
    (
      'Rogue Tabaxi 1',
      'Mavis',
      'Humanoid',
      'Medium',
      'Medium humanoid (Tabaxi)',
      1,
      array['rogue', 'support', 'tabaxi'],
      null,
      'https://lh3.googleusercontent.com/pw/AP1GczP4-jyZuMfsr7JkzYF09_Gtw7n82UhqZyTByJsBkw37b-FQV4UZzLe86tt_19KZohBdL3SxKMbY17Lt1o32GWd1e4YXAd8y99JHKcxI7zihWTBTOVVSzzyY71XwfFxdXaXIz00Qgx1sZHMVhBETVGZJ2g=w1672-h1254-s-no-gm?authuser=0'
    ),
    (
      'Satyr',
      'Mavis',
      'Fey',
      'Medium',
      'Medium fey',
      1,
      array['fey'],
      null,
      'https://lh3.googleusercontent.com/pw/AP1GczNwEYKbHQO541_Dbwnt7IC3Vd74ekmgaSylFWL3B1etLX6p8LZP_o1sedPTMm-scrqJpc1uwErMZoafQWI38LwQEbr6NG6Qk9em9bDmeehFdKvG4l5MZZfG5xtGyalzxBsL3v-369Bv4zGR14PtZZomrg=w1308-h1308-s-no-gm?authuser=0'
    )
) as v(name, owner, creature_type, size, subtitle, quantity, tags, notes, image_url)
where not exists (
  select 1 from public.miniatures m where m.name = v.name
);
