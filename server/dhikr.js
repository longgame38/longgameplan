// A verse for the start of a visit, with the salawat under it.
// Text is the Uthmani text exactly as served by api.alquran.cloud (quran-uthmani edition).
'use strict';

const VERSES = [
  { surah: 'الشرح', aya: 5, text: 'فَإِنَّ مَعَ ٱلْعُسْرِ يُسْرًا' },
  { surah: 'الشرح', aya: 6, text: 'إِنَّ مَعَ ٱلْعُسْرِ يُسْرًۭا' },
  { surah: 'الرحمن', aya: 60, text: 'هَلْ جَزَآءُ ٱلْإِحْسَٰنِ إِلَّا ٱلْإِحْسَٰنُ' },
  { surah: 'الكوثر', aya: 1, text: 'إِنَّآ أَعْطَيْنَٰكَ ٱلْكَوْثَرَ' },
  { surah: 'الضحى', aya: 5, text: 'وَلَسَوْفَ يُعْطِيكَ رَبُّكَ فَتَرْضَىٰٓ' },
  { surah: 'النساء', aya: 106, text: 'وَٱسْتَغْفِرِ ٱللَّهَ ۖ إِنَّ ٱللَّهَ كَانَ غَفُورًۭا رَّحِيمًۭا' },
  { surah: 'نوح', aya: 10, text: 'فَقُلْتُ ٱسْتَغْفِرُوا۟ رَبَّكُمْ إِنَّهُۥ كَانَ غَفَّارًۭا' },
  { surah: 'البقرة', aya: 152, text: 'فَٱذْكُرُونِىٓ أَذْكُرْكُمْ وَٱشْكُرُوا۟ لِى وَلَا تَكْفُرُونِ' },
  { surah: 'آل عمران', aya: 139, text: 'وَلَا تَهِنُوا۟ وَلَا تَحْزَنُوا۟ وَأَنتُمُ ٱلْأَعْلَوْنَ إِن كُنتُم مُّؤْمِنِينَ' },
  { surah: 'البقرة', aya: 45, text: 'وَٱسْتَعِينُوا۟ بِٱلصَّبْرِ وَٱلصَّلَوٰةِ ۚ وَإِنَّهَا لَكَبِيرَةٌ إِلَّا عَلَى ٱلْخَٰشِعِينَ' }
];

const SALAWAT = 'اللهم صل وسلم على نبينا محمد';

function randomVerse() {
  const v = VERSES[Math.floor(Math.random() * VERSES.length)];
  return { text: v.text, surah: v.surah, aya: v.aya, ref: 'سورة ' + v.surah + ': ' + v.aya, salawat: SALAWAT };
}

module.exports = { VERSES, SALAWAT, randomVerse };
