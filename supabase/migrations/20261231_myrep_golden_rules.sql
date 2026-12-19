-- My REP: Sosialisasi "Golden Rules PSMS" PT. Pamapersada Nusantara (20 Oktober 2016), 33 aturan beserta sanksinya, satu ceklist per aturan.
-- Menggantikan dokumen GOLDEN_RULE_2026 yang isinya hanya satu kalimat; dokumen lama dinonaktifkan, tanda tangannya tetap tersimpan.
-- Dipasang bersama aplikasi 1.0.4 (tanda di awal baris sama dengan 20261229_myrep_kebijakan_rev09.sql). Aman dijalankan ulang.
do $$
begin
  if exists (select 1 from public.signing_documents where code = 'GOLDEN_RULES_PSMS_2016') then return; end if;
  update public.signing_documents set active = false where code = 'GOLDEN_RULE_2026' and active;
  insert into public.signing_documents (code, title, description, active) values ('GOLDEN_RULES_PSMS_2016', 'Golden Rules PSMS (Garis Pedoman Disiplin K3LH)',
$isi$># GOLDEN RULES PSMS
> (Garis Pedoman Disiplin K3LH)
> PT. PAMAPERSADA NUSANTARA
Golden Rules PSMS (Garis Pedoman Disiplin K3LH) ini adalah ketentuan khusus tentang K3LH yang merupakan bagian yang tidak terpisahkan dari PKB PT. Pamapersada Nusantara. Apabila terjadi pelanggaran dan ketentuan sanksinya tidak dapat dijalankan karena ada peraturan lain yang lebih mengikat, maka yang diberlakukan adalah peraturan lain yang mengikat tersebut. Penanganan atas pelanggaran aturan-aturan Golden Rules dan dalam proses penentuan putusan sanksi pada pekerja tetap mengacu pada PKB.
# I. Aturan Umum
- 1. Melanggar atau sengaja merusak rambu lalu lintas, media peringatan atau rambu lainnya selain yang sudah diatur secara khusus di lingkungan perusahaan. (Sanksi: SP 1)
- 2. Tidak memiliki Surat Ijin Kerja (Work Permit) untuk pekerjaan yang mewajibkannya (di ruang tertutup dengan akses terbatas misal: maintank, bekerja dengan sumber panas/api dekat bahan bakar, bekerja dengan radioaktif, listrik tegangan tinggi lebih dari 380V, penggalian tanah dekat instalasi kabel/pipa, bekerja di ketinggian lebih dari 5m). Sanksi ini juga berlaku bagi atasan yang memerintahkannya. (Sanksi: SP 3)
- 3. Menyalakan api, membawa/membuang sumber api aktif, atau membuat percikan api di area fuel tank, gudang bahan peledak, area peledakan aktif, kendaraan angkutan bahan bakar/peledak, gudang tabung gas, dan gudang bahan kimia lainnya yang mudah terbakar atau meledak. (Sanksi: SP 3)
- 4. Melanggar SOP (Standard Operating Procedure) blasting yaitu melanggar jarak aman evakuasi, lalai dalam mengisolasi area batas aman peledakan, menerobos blocker, melakukan/memerintahkan orang untuk melakukan kegiatan blasting tanpa lisensi, lalai dalam melakukan pemeriksaan hasil peledakan sehingga bahan peledak/detonator yang tidak meledak tertinggal di tanah. (Sanksi: PHK)
# II. Aturan Tools / Peralatan
- 5. Menggunakan tools/peralatan (power tools, sling/rantai, hook/shackle, stand, tangga/perancah, peralatan listrik, alat las, hammer) tidak sesuai standar PSMS Elemen 10, atau menggunakan tools/peralatan yang dimodifikasi atau buatan sendiri yang belum disetujui melalui proses change management. (Sanksi: SP 1)
# III. Aturan Alat Pelindung Diri
- 6. Tidak memakai Alat Pelindung Diri (APD) atau peralatan keselamatan yang telah ditentukan kecuali yang sudah diatur khusus. (Sanksi: SP 1)
- 7. Tidak memakai Alat Pelindung Diri (APD) atau peralatan keselamatan yang telah ditentukan saat bekerja dengan cara yang benar pada jenis pekerjaan yang berisiko tinggi, jenis APD dan peralatan keselamatan tersebut yaitu: jaket pelampung pada saat di dekat atau di atas air, full body harness di ketinggian lebih dari 5m, dosimeter radiasi radioaktif bagi petugas proteksi radiasi dan petugas radiasi, detektor gas pada pekerjaan di ruang tertutup dengan akses terbatas (confined space). (Sanksi: SP 3)
# IV. Aturan Pengangkatan dan Penyanggaan Beban
- 8. Melanggar prosedur pengangkatan (lifting) atau penyanggaan beban yaitu: tidak ada rigger dalam aktifitas pengangkatan, menggunakan alat angkat yang tidak sesuai, tidak mengisolasi lokasi yang terdapat aktifitas pengangkatan dan penyanggaan beban, menggunakan penyangga beban yang tidak sesuai dengan SWL (Safe Working Load) nya. (Sanksi: SP 2)
# V. Aturan Pengoperasian Peralatan Bergerak Bermotor
- 9. Tidak menjalankan prosedur P2H/pre-use check untuk unit sarana/Alat Produksi dan peralatan lain dengan benar yang mengharuskan pelaksanaan P2H sebelum mengendarai/mengoperasikan unit/peralatan tersebut. (Sanksi: SP 1)
- 10. Tidak menempatkan barang-barang di dalam kabin unit (DT, Prime Mover, LV, Bis, WT, LT, FT, DZ, EX, NPE) pada tempat yang semestinya. (Sanksi: SP 1)
- 11. Menumpang/membawa penumpang: pada alat produksi yang bukan dalam rangka training, ground test, inspeksi, commissioning, observasi atau audit; pada kendaraan dengan melebihi kapasitas tempat duduk/seat belt yang tersedia; pada alat support yang tidak dirancang/tidak tersedia tempat duduk untuk penumpang. (Sanksi: SP 1)
- 12. Menghidupkan/mengoperasikan peralatan bergerak bermotor yang belum lulus commissioning atau mengoperasikan unit yang telah dinyatakan tidak layak pakai (terpasang tanda "Tidak Aman"). (Sanksi: SP 2)
- 13. Mendahului kendaraan lain tidak sesuai dengan prosedur. (Sanksi: SP 2)
- 14. Melanggar jarak aman beriringan antar kendaraan. (Sanksi: SP 2)
- 15. Melanggar prosedur mendekati alat produksi atau melanggar jarak aman parkir dengan alat produksi. (Sanksi: SP 2)
- 16. Mengoperasikan/mengemudikan kendaraan bergerak bermotor dengan kecepatan melebihi 6 - 10 km/jam dari batas kecepatan maksimum yang telah ditentukan. (Sanksi: SP 1)
- 17. Mengoperasikan/mengemudikan kendaraan bergerak bermotor dengan kecepatan melebihi 11 - 20 km/jam dari batas kecepatan maksimum yang telah ditentukan. (Sanksi: SP 2)
- 18. Mengoperasikan/mengemudikan kendaraan bergerak bermotor dengan kecepatan melebihi 21 - 30 km/jam dari batas kecepatan maksimum yang telah ditentukan. (Sanksi: SP 3)
- 19. Mengoperasikan/mengemudikan kendaraan bergerak bermotor dengan kecepatan melebihi 31 km/jam ke atas dari batas kecepatan maksimum yang telah ditentukan. (Sanksi: PHK)
- 20. Melanggar prosedur dumping ke air/lumpur dan atau dumping di ketinggian sesuai dengan peraturan yang berlaku. (Sanksi: SP 3)
- 21. Mengoperasikan peralatan bergerak bermotor sambil melakukan aktivitas lain (termasuk menggunakan telepon genggam) yang tidak sesuai dengan petunjuk operasional. (Sanksi: SP 2)
- 22. Mengoperasikan peralatan bergerak bermotor sambil melakukan aktivitas lain yang tidak sesuai dengan petunjuk operasional hingga menyebabkan kecelakaan. (Sanksi: PHK)
- 23. Mengoperasikan peralatan bergerak bermotor tanpa memiliki lisensi perusahaan yang sesuai kecuali pada saat training yang didampingi oleh Instruktur atau pekerja lain yang ditunjuk menjadi Instruktur. (Sanksi: PHK)
- 24. Memerintahkan bawahannya yang tidak memiliki lisensi perusahaan untuk mengoperasikan peralatan bergerak bermotor. (Sanksi: PHK)
- 25. Tidak melaporkan ke atasan terhadap kondisi fisiknya dalam keadaan fatigue (lelah/mengantuk) dan tetap mengoperasikan peralatan bergerak bermotor sehingga berpotensi menyebabkan kecelakaan. (Sanksi: SP 2)
- 26. Mengoperasikan peralatan bergerak bermotor dalam keadaan fatigue (lelah/mengantuk) hingga menyebabkan kecelakaan. (Sanksi: PHK)
# VI. Aturan Lingkungan Hidup
- 27. Membuang limbah B3 (Bahan Berbahaya dan Beracun) tidak pada tempatnya atau membiarkan tumpahan B3/limbah B3 di tanah/lantai/air lebih dari 24 jam di area yang menjadi tanggung jawabnya. (Sanksi: SP 1)
- 28. Melakukan tindakan yang menyebabkan pencemaran lingkungan berdampak besar, yaitu: dengan sengaja atau karena kelalaiannya mengakibatkan dilampauinya baku mutu lingkungan atau kriteria baku mutu kerusakan lingkungan hidup. (Sanksi: SP 3)
# VII. Aturan Insiden dan Pelaporan
- 29. Tidak melaporkan insiden yang dialaminya dan atau insiden yang terjadi di areal tanggung jawabnya dengan segera setelah terjadi insiden, selambat-lambatnya akhir shift sejak insiden itu terjadi. (Sanksi: SP 1)
- 30. Memindahkan/mengubah/merusak barang bukti di tempat kejadian insiden kecuali atas seijin Project Manager. (Sanksi: SP 1)
# VIII. Aturan Pengisolasian (Lock Out & Tag Out Procedure)
- 31. Tidak memasang label Danger Tag dan Lock Out sesuai prosedur. (Sanksi: SP 2)
- 32. Melepas label Danger Tag dan Lock Out orang lain tanpa mengikuti prosedur atau mengabaikan adanya Danger Tag dan Lock Out. (Sanksi: SP 3)
- 33. Melepas label Danger Tag dan Lock Out orang lain tanpa mengikuti prosedur atau mengabaikan Danger Tag dan Lock Out sehingga mengakibatkan kecelakaan. (Sanksi: PHK)
Catatan: penjelasan lebih rinci yang bersifat teknis termuat dalam "Petunjuk Teknis Golden Rules PSMS".
> Jakarta, 20 Oktober 2016
># Frans Kesuma
> Presiden Direktur
># Mirza Khatib Lubis
> Ketua Umum Serikat Pekerja PAMA$isi$, true);
end $$;
