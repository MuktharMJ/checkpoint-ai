import { fetchShowcaseGames } from '#lib/api.js';

/** @type {import('#lib/api.js').GameSummary[]} */
const FALLBACK_SHOWCASE_METADATA = [
	{
		id: 7331,
		name: "Uncharted 4: A Thief's End",
		slug: 'uncharted-4-a-thief-s-end',
		release_date: '2016-05-10',
		release_year: 2016,
		genres: ['Shooter', 'Adventure'],
		platforms: [{ name: 'PlayStation 4', abbreviation: 'PS4' }],
		cover_url: null,
		cover_url_2x: null,
		artwork_url: null,
		igdb_url: 'https://www.igdb.com/games/uncharted-4-a-thief-s-end'
	},
	{
		id: 119133,
		name: 'Elden Ring',
		slug: 'elden-ring',
		release_date: '2022-02-25',
		release_year: 2022,
		genres: ['Role-playing (RPG)', 'Adventure'],
		platforms: [
			{ name: 'PC (Microsoft Windows)', abbreviation: 'PC' },
			{ name: 'PlayStation 5', abbreviation: 'PS5' }
		],
		cover_url: null,
		cover_url_2x: null,
		artwork_url: null,
		igdb_url: 'https://www.igdb.com/games/elden-ring'
	},
	{
		id: 113112,
		name: 'Hades',
		slug: 'hades',
		release_date: '2020-09-17',
		release_year: 2020,
		genres: ['Role-playing (RPG)', "Hack and slash/Beat 'em up", 'Indie'],
		platforms: [
			{ name: 'PC (Microsoft Windows)', abbreviation: 'PC' },
			{ name: 'Nintendo Switch', abbreviation: 'Switch' }
		],
		cover_url: null,
		cover_url_2x: null,
		artwork_url: null,
		igdb_url: 'https://www.igdb.com/games/hades'
	},
	{
		id: 19560,
		name: 'God of War',
		slug: 'god-of-war--1',
		release_date: '2018-04-20',
		release_year: 2018,
		genres: ['Role-playing (RPG)', 'Adventure'],
		platforms: [{ name: 'PlayStation 4', abbreviation: 'PS4' }],
		cover_url: null,
		cover_url_2x: null,
		artwork_url: null,
		igdb_url: 'https://www.igdb.com/games/god-of-war--1'
	},
	{
		id: 14593,
		name: 'Hollow Knight',
		slug: 'hollow-knight',
		release_date: '2017-02-24',
		release_year: 2017,
		genres: ['Platform', 'Adventure', 'Indie'],
		platforms: [{ name: 'PC (Microsoft Windows)', abbreviation: 'PC' }],
		cover_url: null,
		cover_url_2x: null,
		artwork_url: null,
		igdb_url: 'https://www.igdb.com/games/hollow-knight'
	},
	{
		id: 7346,
		name: 'The Legend of Zelda: Breath of the Wild',
		slug: 'the-legend-of-zelda-breath-of-the-wild',
		release_date: '2017-03-03',
		release_year: 2017,
		genres: ['Adventure', 'Puzzle'],
		platforms: [{ name: 'Nintendo Switch', abbreviation: 'Switch' }],
		cover_url: null,
		cover_url_2x: null,
		artwork_url: null,
		igdb_url: 'https://www.igdb.com/games/the-legend-of-zelda-breath-of-the-wild'
	}
];

/** @type {import('./$types').PageServerLoad} */
export async function load({ fetch }) {
	const live = await fetchShowcaseGames({
		fetchFn: fetch,
		signal: AbortSignal.timeout(1800)
	});

	const hasLiveArtwork = live.length > 0;
	const showcaseGames = hasLiveArtwork ? live : FALLBACK_SHOWCASE_METADATA;

	return {
		showcaseGames,
		showcaseLive: hasLiveArtwork
	};
}
