begin;
delete from public.recipes where media is null or media = '[]'::jsonb;
alter table public.recipes add constraint recipes_require_pdf check (
  media is not null and jsonb_typeof(media) = 'array' and media <> '[]'::jsonb
  and jsonb_path_query_array(media, '$[*] ? (@.src.type() == "string" && @.src != "" && @.pdf.name.type() == "string" && @.pdf.name != "")') = media
);
commit;
