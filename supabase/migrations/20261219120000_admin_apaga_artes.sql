-- Admin apaga do storage as artes da pauta que excluiu.
--
-- Excluir a pauta leva as linhas junto (cascata), mas o arquivo no bucket
-- `pauta-arquivos` ficava: não havia policy de DELETE em storage.objects, e o
-- `remove()` do painel voltava sem erro e sem apagar nada. Com o bucket
-- privado o órfão não vaza, mas é arte de cliente guardada sem dono.
--
-- Só admin, igual à policy `pautas_delete`. O painel só pede para apagar
-- arquivo que nenhuma outra pauta usa. Aditiva: não muda nenhuma policy antiga.

drop policy if exists pauta_arquivos_admin_apaga on storage.objects;
create policy pauta_arquivos_admin_apaga on storage.objects
  for delete to authenticated
  using (bucket_id = 'pauta-arquivos' and public.is_admin());
