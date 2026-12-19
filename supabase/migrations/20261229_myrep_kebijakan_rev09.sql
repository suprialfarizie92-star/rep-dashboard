-- My REP: isi Kebijakan K3LH diganti dengan dokumen resmi PT. REP No. 1.3/SMKP/REP/V/2026 Revisi 09 (12 Mei 2026).
-- Versi baru = tanda tangan baru; versi lama dan tanda tangannya tetap tersimpan. Aman dijalankan ulang.
-- Tanda di awal baris: "# " judul bagian, "- " poin berceklist, "* " poin bacaan, "> " rata tengah, "># " rata tengah tebal.
-- Dipasang bersama aplikasi 1.0.4; versi sebelumnya menampilkan tanda-tanda ini apa adanya.
do $$
begin
  if exists (select 1 from public.myrep_kebijakan where kode = 'K3LH_REV09') then return; end if;
  update public.myrep_kebijakan set aktif = false where jenis = 'K3LH' and aktif;
  insert into public.myrep_kebijakan (kode, jenis, judul, isi, pernyataan, diubah_oleh) values (
    'K3LH_REV09', 'K3LH', 'Kebijakan K3, KO, LH & Energi',
$isi$># KEBIJAKAN KESELAMATAN, KESEHATAN KERJA, KESELAMATAN OPERASI, LINGKUNGAN HIDUP DAN ENERGI
> PT. RYAN EKA PRATAMA
> Doc.no: 1.3/SMKP/REP/V/2026 (Revisi 09)
# VISI
Menjadi Perusahaan penyedia jasa pertambangan tingkat nasional yang handal dengan Keselamatan Kerja dan Produktivitas Optimal serta Ramah Lingkungan
# MISI
* Memberikan pelayanan terbaik kepada pelanggan
* Memberikan kesempatan kepada karyawan untuk mengembangkan kompetensi dalam rangka mewujudkan visi Perusahaan
* Memberi manfaat sebesar-besarnya kepada Masyarakat, Bangsa dan Negara
# TUJUAN
Menjadikan Keselamatan, Kesehatan Kerja, Keselamatan Operasi, pengelolaan Lingkungan Hidup dan Energi sebagai budaya kerja di lingkungan perusahaan, sehingga tercipta kegiatan operasional yang aman, efisien dan produktif.
# KOMITMEN
- Meningkatkan kinerja perusahaan secara berkesinambungan guna mencapai produktivitas optimal, operasional yang handal, efisien, serta mendukung terciptanya Zero Accident dan Zero Fatality.
- Memastikan semua bahaya dan risiko kesehatan kerja dikelola dengan efektif untuk mencegah terjadinya penyakit akibat kerja dan mencegah kejadian akibat penyakit tenaga kerja.
- Semua karyawan bebas dari NARKOBA dan mengelola HIV AIDS secara efektif.
- Menggunakan, menjaga dan merawat semua sarana, prasarana, instalasi dan peralatan kerja serta peralatan pendukung lainnya untuk meminimalkan kerusakan prematur yang dapat menimbulkan hambatan operasional dan kerugian harta benda, sarana, prasarana, instalasi, peralatan pertambangan (SPIP) serta peralatan pendukung lainnya.
- Melaksanakan kegiatan usaha jasa pertambangan secara aman, efisien, patuh terhadap peraturan perundangan, serta mengutamakan keselamatan pertambangan dan perlindungan lingkungan.
- Mendorong keterlibatan karyawan dalam partisipasi, konsultasi, peningkatan kompetensi, disiplin operasional dan budaya keselamatan secara berkelanjutan untuk mencapai kinerja K3, KO, LH dan Energi yang optimal.
- Menjamin mutu operasional jasa pertambangan melalui penerapan standar kerja, pengendalian risiko, peningkatan produktivitas sebagai upaya untuk peningkatan kepuasan pelanggan.
Kita akan terus berusaha melaksanakan perbaikan dan peningkatan kualitas secara berkesinambungan dalam rangka meningkatkan pelayanan kepada para pihak terkait.
> Balikpapan, 12 Mei 2026
># PARWOTO
> Direktur Utama$isi$,
    'Saya telah menerima, mengetahui, dan memahami Kebijakan Keselamatan, Kesehatan Kerja, Keselamatan Operasi, Lingkungan Hidup dan Energi PT. Ryan Eka Pratama',
    'Admin');
end $$;
