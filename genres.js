// The genres players can switch on and off. An artist can be in several kinds of one genre.
// Artists that are not listed here count as the first kind of their genre in songs.js.
const GENRES = [
  ["hits", "Hits", { pop: "Pop", old: "70s and 80s", hiphop: "Hip-hop", soul: "R&B and soul", dance: "Dance", kpop: "K-pop", euro: "Eurovision" }],
  ["rock", "Rock", { alt: "Alternative", classic: "Classic rock", hard: "Hard rock", punk: "Punk and emo", grunge: "Grunge" }],
  ["metal", "Metal", { heavy: "Heavy metal", thrash: "Thrash", doom: "Doom", nu: "Nu metal", power: "Power and symphonic", core: "Metalcore", prog: "Progressive", extreme: "Death and black" }],
  ["bg", "Български", { bgpop: "Поп", estrada: "Естрада", bgrock: "Рок", bgrap: "Рап" }],
  ["folk", "Поп-фолк", { folk: "Поп-фолк" }]
];
const ARTIST_KINDS = {
  old: "ABBA|Wham!|Billy Joel|Michael Jackson|Bee Gees|Gloria Gaynor|a-ha|Cyndi Lauper|Neil Diamond|Eurythmics|Rick Astley|Bonnie Tyler|George Michael|Village People|Elton John|The Proclaimers|Leonard Cohen|The Beach Boys|Phil Collins|Depeche Mode|Modern Talking|Boney M.|Donna Summer|Mike Oldfield|Berlin|Tom Jones|Roxette|Mungo Jerry|Ray Parker Jr.|New Order|Lipps Inc.|Frankie Goes to Hollywood|Duran Duran|Pet Shop Boys|Van Morrison|Chic|Tears for Fears|Robert Palmer|Alphaville|Supertramp|Olivia Newton-John|Rod Stewart|Fine Young Cannibals|Steve Winwood|Bette Midler|Kate Bush|Glenn Miller|Mr. Mister|Martika|Gary Numan|Gazebo|Taylor Dayne|Spandau Ballet|The B-52's|F. R. David|Madonna|Cher|Earth, Wind & Fire|The Pointer Sisters|Stevie Wonder|Lionel Richie",
  hiphop: "Eminem|Coolio|Wiz Khalifa|50 Cent|Jay-Z|Lil Nas X|Macklemore & Ryan Lewis|Kanye West|Post Malone|B.o.B|Nelly|24kGoldn|Dr. Dre|K’naan|Drake|XXXTentacion|Cardi B|Nicki Minaj|T.I.|Flo Rida|Pitbull|Bad Meets Evil|Iggy Azalea|Logic|Kendrick Lamar|Busta Rhymes|Travie McCoy|Common|Bloodhound Gang|Gym Class Heroes|Megan Thee Stallion|Lil Pump|Afroman|Travis Scott|Migos|Juice Wrld|bbno$|Desiigner|Ice Cube|Lil Wayne|Fort Minor|D12|The Carters|6ix9ine|Jack Harlow|Metro Boomin|The Game|The Notorious B.I.G.|Madcon|Machine Gun Kelly|Tinie Tempah|Masked Wolf|Roddy Ricch|Saint Jhn|Mike WiLL Made-It|DJ Khaled|M.I.A.|The Kid Laroi|Bomfunk MC's|Doja Cat|Black Eyed Peas",
  soul: "Alicia Keys|Whitney Houston|Mariah Carey|Beyoncé|Destiny's Child|John Legend|The Weeknd|Amy Winehouse|Otis Redding|Stevie Wonder|The Temptations|Usher|Sam Cooke|Bill Withers|Lauryn Hill|Sade|TLC|Ciara|Ne-Yo|Chris Brown|Akon|SZA|Khalid|Blu Cantrell|Earth, Wind & Fire|Lionel Richie|Seal|Quincy Jones|Lisa Stansfield|The Pointer Sisters|All-4-One|Rag'n'Bone Man|JoJo|Tyla|Raye|Lizzo",
  dance: "Avicii|David Guetta|Daft Punk|Eiffel 65|Haddaway|Major Lazer|Clean Bandit|Kygo|Calvin Harris|DJ Snake|Martin Garrix|Marshmello|Alan Walker|Zedd|Eric Prydz|Silk City|The Chainsmokers|Duck Sauce|Alice DeeJay|Kungs|Cascada|Vengaboys|Jax Jones|C+C Music Factory|Skrillex|Alesso|Robin Schulz|Surf Mesa|Corona|Tiësto|Technotronic|Fatboy Slim|Everything but the Girl|Duke Dumont|Kiesza|Rudimental|Topic|Gigi D'Agostino|Justice|M83|Kavinsky|Bag Raiders|Mr. Probz|Massive Attack|Enigma|Inna|Alexandra Stan|LSD|Naughty Boy|Arash|Aqua",
  kpop: "BTS|Blackpink|Jennie|Lisa|Rosé|Jung Kook|BigBang|K/DA|NewJeans|Exo|Illit|Katseye|Fifty Fifty|Psy",
  euro: "Conchita Wurst|Loreen|Nemo|Duncan Laurence|Noam Bettan|Kyle Alessandro|Amir|Jérémie Makiese|Debrah Scarlett|Juliana Pasha|Mei Finegold|Essyla|Army of Lovers|Dara",
  alt: "The Black Keys|Walk the Moon|The Lumineers|Milky Chance|Panic! at the Disco|Florence + the Machine|Train|5 Seconds of Summer|The Connells|INXS|Hozier|Gorillaz|Capital Cities|Coldplay|Plain White T's|Tom Odell|Passenger|Rage Against the Machine",
  classic: "The Beatles|Journey|Queen|Toto|Led Zeppelin|Survivor|The Police|Eagles|John Lennon|Foreigner|The Rolling Stones|Pink Floyd|The Who|Creedence Clearwater Revival|Kansas|Blue Öyster Cult|Steppenwolf|The Doors|Dire Straits|David Bowie|Tom Petty|Bruce Springsteen|Fleetwood Mac|The Kinks|The Boomtown Rats|Sting|Kim Carnes|Canned Heat|Cream|Steve Miller Band|Santana|Elvis Presley|Roy Orbison|Cat Stevens|Genesis|Peter Gabriel|Paul Simon|Stevie Nicks|The J. Geils Band|Midnight Oil|Men at Work|Billy Idol|Bryan Adams|Richard Marx|Culture Club|Suzanne Vega|Deep Purple",
  hard: "Bon Jovi|Jon Bon Jovi|Aerosmith|Guns N' Roses|AC/DC|Europe|Scorpions|Van Halen|Kiss|Alice Cooper|Extreme|Deep Purple|Led Zeppelin|Alannah Myles|Nickelback|The Pretty Reckless|Creed|3 Doors Down|Hoobastank|Three Days Grace|Skillet",
  punk: "Green Day|Sum 41|Blink-182|The Offspring|The Clash|Avril Lavigne|Paramore|My Chemical Romance|Fall Out Boy|Rise Against|The Hives",
  grunge: "Nirvana|Soundgarden|Alice in Chains|Hole",
  heavy: "Black Sabbath|Iron Maiden|Motörhead|Ozzy Osbourne|Metallica|Disturbed|Avenged Sevenfold|Marilyn Manson|Ghost",
  thrash: "Metallica", doom: "Black Sabbath",
  nu: "Linkin Park|Slipknot|Korn|Limp Bizkit|System of a Down|Papa Roach|Crazy Town|P.O.D.|Stone Sour|Serj Tankian",
  power: "Evanescence", core: "Bring Me the Horizon|Bullet for My Valentine", prog: "Tool", extreme: "",
  estrada: "Емил Димитров|Тодор Колев|Орлин Горанов|Тони Димитрова|Васил Найденов|Дует Ритон|Богдана Карадочева|Тоника СВ|Веселин Маринов|Мими Иванова|Лили Иванова|Тоника Домини|Мими Иванова и Борис Гуджунов|Дует Шик|Йорданка Христова|Панайот Панайотов|Паша Христова|Ваня Костова|Чочо Владовски|Михаил Белчев",
  bgrock: "Уикеда|Щурците|Ахат|Тангра|Б.Т.Р.|Атлас|ФСБ|Контрол|Д2|Сигнал|Юпитер 7|Остава|Диана Експрес|Керана и космонавтите|Милена Славова|Хиподил|P.I.F.|Мери Бойс Бенд|Георги Минчев|Стефан Вълдобрев|Молец|F.O. и Пеева",
  bgrap: "Криско|VessoU|Ъпсурт|Marianoff и Лъчо"
};
