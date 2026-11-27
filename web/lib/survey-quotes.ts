/**
 * SurveyQuote is something that an astronomer said or wrote, with where it can
 * be read.
 */
export interface SurveyQuote {
	/** The words, in their own language. A blank line separates paragraphs. */
	text: string;

	/** The language that the words are in. */
	language: string;

	/** The words in English, if they are in another language. */
	translation?: {
		text: string;

		/** Who translated them and when, such as "Jane Doe, 1920". */
		by: string;
	};

	/** Who said or wrote it. */
	by: string;

	/** Where it was said or written, such as the title of the work. */
	work: string;

	/**
	 * The page of the primary source, which is the text of the work itself, or,
	 * for words in another language, the page of the published translation that
	 * names its translator.
	 */
	url: string;
}

/**
 * Some things that astronomers said or wrote, each checked word for word
 * against the page that it links to. The long s of old print is written as
 * "s". A quote that could not be checked is not here, and neither is one that
 * is not in English and has no published translation. A few at the end are
 * jokes from fiction, as the moon's quotes have, each checked against a
 * transcript.
 */
export const surveyQuotes: readonly SurveyQuote[] = [
	{
		text: "I have counted one hundred nebulæ to-day, and this evening I saw an object which I believe will prove to-morrow night to be a comet.",
		language: "English",
		by: "Caroline Herschel",
		work: "Journal, 1 August 1786, in Memoir and Correspondence of Caroline Herschel, 1876, page 64",
		url: "https://archive.org/details/memoircorrespond00hers/page/64/mode/1up",
	},
	{
		text: "The world of learning is so broad, and the human soul is so limited in power! We reach forth and strain every nerve, but we seize only a bit of the curtain that hides the infinite from us.",
		language: "English",
		by: "Maria Mitchell",
		work: "Diary, 17 October 1854, in Maria Mitchell: Life, Letters, and Journals, 1896, page 34",
		url: "https://archive.org/details/mariamitchelllif00mitcrich/page/34/mode/1up",
	},
	{
		text: "A small apparatus well used will do wonders. A celebrated chemist ordered his servant to bring in the laboratory—on a tray! Newton rolled up the cover of a book; he put a small glass at one end, and a large brain at the other—it was enough.",
		language: "English",
		by: "Maria Mitchell",
		work: "Journal, July 1887, in Maria Mitchell: Life, Letters, and Journals, 1896, page 180",
		url: "https://archive.org/details/mariamitchelllif00mitcrich/page/180/mode/1up",
	},
	{
		text: "Unlike telescopic observations, the photographs are available always, at any time during the day or night, for consultation and examination.",
		language: "English",
		by: "Williamina Fleming",
		work: "A Field for Woman’s Work in Astronomy, Astronomy and Astro-Physics, October 1893, page 688",
		url: "https://archive.org/details/sim_astronomy-and-astro-physics_1893-10_12_8/page/n17/mode/1up",
	},
	{
		text: "Est enim GALAXYA nihil aliud, quam innumerarum Stellarum coaceruatim consitarum congeries; in quamcunq; enim regionem illius Perspicillum dirigas, statim Stellarum ingens frequentia se se in conspectum profert, quarum complures satis magnæ, ac valde conspicuæ videntur; sed exiguarum multitudo prorsus inexplorabilis est.",
		language: "Latin",
		translation: {
			text: "…the Galaxy is nothing else but a mass of innumerable stars planted together in clusters. Upon whatever part of it you direct the telescope straightway a vast crowd of stars presents itself to view…",
			by: "Edward Stafford Carlos, 1880",
		},
		by: "Galileo Galilei",
		work: "Sidereus Nuncius, 1610",
		url: "https://archive.org/download/thesiderealmesse46036gut/46036-0.txt",
	},
	{
		text: "…in tantam rei istius admirationem sum adductus, vt de fide, proprijs oculis adhibenda, dubitare, non puduerit. Cum vero & ab alijs loco monstrato conspici posse animaduertissem, stellam reuera illic apparere, nullum mihi amplius mouebatur dubium.",
		language: "Latin",
		translation: {
			text: "I was so astonished at this sight that I was not ashamed to doubt the trustworthiness of my own eyes. But when I observed that others, too, on having the place pointed out to them, could see that there was really a star there, I had no further doubts.",
			by: "John H. Walden, 1928",
		},
		by: "Tycho Brahe",
		work: "De Nova Stella, 1573",
		url: "https://archive.org/details/sourcebookinastr0000dwal/page/n34/mode/1up",
	},
	{
		text: "Hence I dare venture to foretell, That it will return again in the Year 1758.",
		language: "English",
		by: "Edmond Halley",
		work: "A Synopsis of the Astronomy of Comets, 1705, page 22",
		url: "https://archive.org/details/synopsisofastron00hall/page/n27/mode/1up",
	},
	{
		text: "Seeing is in some respect an art which must be learnt. … Many a night have I been practising to see, and it would be strange if one did not acquire a certain dexterity by such constant practice.",
		language: "English",
		by: "William Herschel",
		work: "Letter to William Watson, 7 January 1782, in The Scientific Papers of Sir William Herschel, 1912",
		url: "https://archive.org/details/scientificpapers032804mbp/page/n44/mode/1up",
	},
	{
		text: "Next in importance to a steady air comes attentive perception on the part of the observer. … revelations of detail come only to those who patiently watch for the few good moments among the many poor.",
		language: "English",
		by: "Percival Lowell",
		work: "Mars, 1896, page 139",
		url: "https://archive.org/details/mars00lowe/page/n190/mode/1up",
	},
	{
		text: "It is not our task actively to “probe”; we learn what we do learn by awaiting and interpreting the messages dispatched to us by the objects of nature.",
		language: "English",
		by: "Arthur Eddington",
		work: "The Internal Constitution of the Stars, 1926, page 1",
		url: "https://archive.org/details/internalconstitu0000unse_n4w5/page/n12/mode/1up",
	},
	{
		text: "Eventually, we reach the dim boundary—the utmost limits of our telescopes. There, we measure shadows, and we search among ghostly errors of measurement for landmarks that are scarcely more substantial.\n\nThe search will continue.",
		language: "English",
		by: "Edwin Hubble",
		work: "The Realm of the Nebulae, 1936, page 202",
		url: "https://archive.org/details/in.ernet.dli.2015.210893/page/n221/mode/1up",
	},
	{
		text: "We especially need imagination in science. It is not all mathematics, nor all logic, but it is somewhat beauty and poetry.",
		language: "English",
		by: "Maria Mitchell",
		work: "Maria Mitchell: Life, Letters, and Journals, 1896, page 186",
		url: "https://archive.org/details/mariamitchelllif00mitcrich/page/186/mode/1up",
	},
	{
		text: "At terrestrial temperatures matter has complex properties which are likely to prove most difficult to unravel; but it is reasonable to hope that in a not too distant future we shall be competent to understand so simple a thing as a star.",
		language: "English",
		by: "Arthur Eddington",
		work: "The Internal Constitution of the Stars, 1926, page 393",
		url: "https://archive.org/details/internalconstitu0000unse_n4w5/page/n404/mode/1up",
	},
	{
		text: "Every student who enters upon a scientific pursuit, especially if at a somewhat advanced period of life, will find not only that he has much to learn, but much also to unlearn.",
		language: "English",
		by: "John Herschel",
		work: "Outlines of Astronomy, 1893 edition, page 1",
		url: "https://archive.org/details/outlinesofastron00hersuoft/page/n30/mode/1up",
	},
	{
		text: "To the natural philosopher there is no natural object unimportant or trifling. From the least of nature’s works he may learn the greatest lessons.",
		language: "English",
		by: "John Herschel",
		work: "A Preliminary Discourse on the Study of Natural Philosophy, 1831, page 14",
		url: "https://archive.org/details/preliminarydisco00hers_0/page/n27/mode/1up",
	},
	{
		text: "My bedroom had a window to the south, and a small closet near had one to the north. At these I spent many hours, studying the stars by the aid of the celestial globe.",
		language: "English",
		by: "Mary Somerville",
		work: "Personal Recollections, 1874, page 30",
		url: "https://archive.org/details/b33780249/page/n41/mode/1up",
	},
	{
		text: "Many people evidently think the science of astronomy consists entirely in observing the stars, for I have been frequently asked if I passed my nights looking through a telescope, and I have astonished the enquirers by saying I did not even possess one.",
		language: "English",
		by: "Mary Somerville",
		work: "Personal Recollections, 1874, page 47",
		url: "https://archive.org/details/b33780249/page/n58/mode/1up",
	},
	{
		text: "It is by our own observation that we learn to know; it is by this that our perceptions become keener, and our interpretations more certain.",
		language: "English",
		by: "Annie and Walter Maunder",
		work: "The Heavens and Their Story, 1908, page 100",
		url: "https://archive.org/details/heavenstheirstor00maunrich/page/n105/mode/1up",
	},
	{
		text: "And each of these cosmical grains of dust has a theory far more complex than that of Jupiter; it bears within it the secret of its origin, and fulfils a function in the universe.",
		language: "English",
		by: "Agnes Clerke",
		work: "A Popular History of Astronomy during the Nineteenth Century, 1885, page 452",
		url: "https://archive.org/details/popularhistory00clerrich/page/n473/mode/1up",
	},
	{
		text: "Do not avoid the trouble of recording regularly all you see, under the impression that it is of no use. If it has no other good effect, it tends to form a valuable habit of accuracy; and you might find it of unexpected importance.",
		language: "English",
		by: "Thomas William Webb",
		work: "Celestial Objects for Common Telescopes, 1881, page 17",
		url: "https://archive.org/details/celestialobject06webbgoog/page/n34/mode/1up",
	},
	{
		text: "If the pure and elevated pleasure to be derived from the possession and use of a good telescope … were generally known, I am certain that no instrument of science would be more commonly found in the homes of intelligent people.",
		language: "English",
		by: "Garrett P. Serviss",
		work: "Pleasures of the Telescope, 1901, page 1",
		url: "https://archive.org/details/pleasuresofteles00servrich/page/n14/mode/1up",
	},
	{
		text: "The measurement of the distance of a satellite is not a job to be done in an evening; it requires patient labor extending through months and years, and then is not as exact as the astronomer would wish. He does the best he can, and must be satisfied with that.",
		language: "English",
		by: "Simon Newcomb",
		work: "Side-lights on Astronomy, 1906, page 139",
		url: "https://archive.org/details/sidelightsonastr00newcrich/page/n164/mode/1up",
	},
	{
		text: "Étrange réalité : l’état normal de l’univers, c’est la nuit. Ce que nous appelons le jour n’existe pour nous que parce que nous sommes près d’une étoile.",
		language: "French",
		translation: {
			text: "Strange reality!—the normal state of the universe is night. What we call day only exists for us because we are near a star.",
			by: "J. Ellard Gore, 1894",
		},
		by: "Camille Flammarion",
		work: "Astronomie populaire, 1881",
		url: "https://archive.org/details/popularastronom00flamgoog/page/n581/mode/1up",
	},
	{
		text: "Enfin, plusieurs siècles de travaux ont fait tomber le voile qui cachait à ses yeux, le système du monde. Alors il s’est vu sur une planète presque imperceptible dans le système solaire dont la vaste étendue n’est elle-même, qu’un point insensible dans l’immensité de l’espace.",
		language: "French",
		translation: {
			text: "The labour of many ages has at length withdrawn the veil which covered the system. And man now appears, upon a small planet, almost imperceptible in the vast extent of the solar system, itself only an insensible point in the immensity of space.",
			by: "Henry H. Harte, 1830",
		},
		by: "Pierre-Simon Laplace",
		work: "Exposition du système du monde",
		url: "https://archive.org/details/systemofworldtra02lapluoft/page/n351/mode/1up",
	},
	{
		text: "We inhabitants of the earth enjoy a piece of good fortune to which we give very little thought, which, indeed, we take almost as much for granted as the air we breathe—I mean the fact that we have a transparent atmosphere.",
		language: "English",
		by: "James Jeans",
		work: "The Stars in Their Courses, 1931, page 1",
		url: "https://archive.org/details/starsintheircour00jean/page/n18/mode/1up",
	},
	{
		text: "Οἶδ’ ὅτι θνατὸς ἐγὼ καὶ ἐφάμερος· ἀλλ’ ὅταν ἄστρων\nμαστεύω πυκινὰς ἀμφιδρόμους ἕλικας,\nοὐκέτ’ ἐπιψαύω γαίης ποσίν, ἀλλὰ παρ’ αὐτῷ\nΖανὶ θεοτρεφέος πίμπλαμαι ἀμβροσίης.",
		language: "Ancient Greek",
		translation: {
			text: "I know that I am mortal, a creature of a day; but when I search into the multitudinous revolving spirals of the stars my feet no longer rest on the earth, but, standing by Zeus himself, I take my fill of ambrosia, the food of the gods.",
			by: "W. R. Paton, 1917",
		},
		by: "Ptolemy",
		work: "Greek Anthology, IX.577",
		url: "https://archive.org/details/greekanthologyv00patogoog/page/n333/mode/1up",
	},
	{
		text: "If the difficulties of this problem should overwhelm the mind, let it be remembered that the astronomer has ever lived, and never dies. The sentinel upon the watchtower is relieved from duty, but another takes his place, and the vigil is unbroken.",
		language: "English",
		by: "Ormsby MacKnight Mitchel",
		work: "The Planetary and Stellar Worlds, 1848, page 21",
		url: "https://archive.org/details/planetaryandste03mitcgoog/page/n26/mode/1up",
	},
	{
		text: "The first astronomer was primitive man, who ordered his life by the stars.",
		language: "English",
		by: "George Ellery Hale",
		work: "Beyond the Milky Way, 1926, page 1",
		url: "https://archive.org/details/beyondmilkyway0000geor/page/n22/mode/1up",
	},
	{
		text: "Visual means … could give only the vaguest and most uncertain ideas of its wonderful structure. But the extended views given us by the wide field of the rapid portrait lens, place before us the Milky Way in all its sublimity.",
		language: "English",
		by: "E. E. Barnard",
		work: "Photographs of Comets, and of the Milky Way, 1899, page 355",
		url: "https://archive.org/details/photographsofcom00barn/page/n4/mode/1up",
	},
	{
		text: "…at hic jam Oculi ipsi nova veluti janua cæli patefacta in conspectum rerum abstrusarum adducuntur.",
		language: "Latin",
		translation: {
			text: "…but now our very eyes, as if a new door of heaven had been opened, are led to the view of matters once hidden from them.",
			by: "Edward Stafford Carlos, 1880",
		},
		by: "Johannes Kepler",
		work: "Dioptrice, 1611, the preface",
		url: "https://archive.org/download/thesiderealmesse46036gut/46036-0.txt",
	},
	{
		text: "Their mission is to collect, collate, correlate, and digest the mass of observations and papers—to chronicle, in short, on one hand; and on the other, to discuss and suggest, and to expound…",
		language: "English",
		by: "Margaret Lindsay Huggins",
		work: "Agnes Mary Clerke and Ellen Mary Clerke: An Appreciation, 1907, page 17",
		url: "https://archive.org/details/agnesmaryclerkee00hugg/page/n36/mode/1up",
	},
	{
		text: "The problem is so vast that we might despair of any completed result of our tasks were it not for the wonderful correlation … among apparently disjointed investigations. That every fact is a valuable factor in the mighty whole should encourage each worker…",
		language: "English",
		by: "Annie J. Cannon",
		work: "The Henry Draper Memorial, 1915, page 215",
		url: "https://archive.org/details/henrydrapermemor00cann/page/n30/mode/1up",
	},
	{
		text: "And pray that there's intelligent life somewhere up in space\n'Cause there's bugger all down here on Earth",
		language: "English",
		by: "Eric Idle, singing",
		work: "Monty Python's The Meaning of Life, 1983, “Galaxy Song”",
		url: "https://www.springfieldspringfield.co.uk/movie_script.php?movie=the-meaning-of-life",
	},
	{
		text: "Space… is big. Really big. You just won't believe how vastly, hugely, mind-bogglingly big it is.",
		language: "English",
		by: "Douglas Adams",
		work: "The Hitchhiker's Guide to the Galaxy, 2005 film",
		url: "https://www.springfieldspringfield.co.uk/movie_script.php?movie=the-hitchhikers-guide-to-the-galaxy",
	},
	{
		text: "Far out, in the uncharted backwaters at the unfashionable end of the Western Spiral arm of the Galaxy, lies a small unregarded yellow sun.",
		language: "English",
		by: "The Book, voiced by Peter Jones",
		work: "The Hitchhiker's Guide to the Galaxy, 1981, episode 2",
		url: "https://www.springfieldspringfield.co.uk/view_episode_scripts.php?tv-show=the-hitchhikers-guide-to-the-galaxy&episode=s01e02",
	},
	{
		text: "They went unnoticed at Goonhilly, they passed over Cape Canaveral without a blip, and Woomera and Jodrell Bank looked straight through them; a pity, because it was the sort of thing they'd looked for for ages.",
		language: "English",
		by: "The Book, voiced by Peter Jones",
		work: "The Hitchhiker's Guide to the Galaxy, 1981, episode 1",
		url: "https://www.springfieldspringfield.co.uk/view_episode_scripts.php?tv-show=the-hitchhikers-guide-to-the-galaxy&episode=s01e01",
	},
	{
		text: "We've travelled through the galaxy for three million years, and discovered that the highest form of life is Man and the lowest is a man who works for the post office.",
		language: "English",
		by: "Red Dwarf's distress call",
		work: "Red Dwarf, “Confidence and Paranoia”, 1988",
		url: "https://www.springfieldspringfield.co.uk/view_episode_scripts.php?tv-show=red-dwarf&episode=s01e05",
	},
	{
		text: "To infinity and beyond!",
		language: "English",
		by: "Buzz Lightyear, voiced by Tim Allen",
		work: "Toy Story, 1995",
		url: "https://www.springfieldspringfield.co.uk/movie_script.php?movie=toy-story",
	},
];
