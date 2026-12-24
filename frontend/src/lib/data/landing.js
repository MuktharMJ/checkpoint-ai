/**
 * Sample data for the Checkpoint AI Sprint 02 landing experience.
 * All save files, timeline entries, and AI responses are static sample data
 * demonstrating planned product capabilities.
 */

export const SECTIONS = [
	{ id: 'start', label: 'Start' },
	{ id: 'spoilers', label: 'Spoiler shield' },
	{ id: 'journey', label: 'Your journey' },
	{ id: 'discover', label: 'Discovery' },
	{ id: 'save', label: 'Save point' }
];

export const SAMPLE_SAVES = [
	{
		slot: 'SLOT 01',
		title: 'The Last of Us',
		chapter: 'Tommy’s Dam',
		progress: 55,
		currentChapter: 7,
		totalChapters: 12,
		playtime: '9h 12m',
		lastPlayed: '22 Dec 2026',
		sceneId: 'watchtower',
		recapSnippet:
			'You reached the hydroelectric dam in Jackson County looking for Tommy. Spoilers past Chapter 7 remain sealed.',
		palette: {
			skyTop: '#161b26',
			skyBottom: '#42525c',
			horizon: '#8ba39d',
			mid: '#2b3d3b',
			fore: '#0e1318',
			accent: '#9d80ff'
		}
	},
	{
		slot: 'SLOT 02',
		title: 'Uncharted 4',
		chapter: 'Ch. 10: The Twelve Towers',
		progress: 45,
		currentChapter: 10,
		totalChapters: 22,
		playtime: '7h 40m',
		lastPlayed: '6 Dec 2026',
		sceneId: 'archipelago',
		recapSnippet:
			'Crossing the volcanic plains of Madagascar with Sam and Sully in search of Avery’s next marker.',
		palette: {
			skyTop: '#152538',
			skyBottom: '#3e6d82',
			horizon: '#c9b79c',
			mid: '#25444c',
			fore: '#0d1820',
			accent: '#9d80ff'
		}
	},
	{
		slot: 'SLOT 03',
		title: 'Red Dead Redemption 2',
		chapter: 'Ch. 3: Clemens Point',
		progress: 42,
		currentChapter: 3,
		totalChapters: 6,
		playtime: '27h 05m',
		lastPlayed: '14 Nov 2026',
		sceneId: 'mesa',
		recapSnippet:
			'The gang has set up camp beside Flat Iron Lake near Rhodes. Tensions with local families are rising.',
		palette: {
			skyTop: '#1c182c',
			skyBottom: '#5e3c58',
			horizon: '#d89b79',
			mid: '#38253b',
			fore: '#120d17',
			accent: '#9d80ff'
		}
	}
];

export const SPOILER_STORY = [
	'You leave the harbour town with your sister’s compass.',
	'A ferryman takes you across, and asks for no payment.',
	'The compass stops pointing north.',
	'The ferryman has made this crossing with her before.',
	'Your sister drew the map you have been following.'
];

export const SPOILER_QUESTIONS = [
	{
		prompt: 'What was I doing?',
		/** @param {number} checkpoint */
		answer: (checkpoint) =>
			`${SPOILER_STORY[checkpoint - 1]} That is your latest recorded moment.`
	},
	{
		prompt: 'Who is the ferryman?',
		/** @param {number} checkpoint */
		answer: (checkpoint) =>
			checkpoint < 4
				? 'A quiet man who took you across the water. That is all your current save knows about him.'
				: 'He has made this crossing with your sister before.'
	},
	{
		prompt: 'How does it end?',
		/** @param {number} _checkpoint */
		answer: (_checkpoint) => 'That is ahead of your checkpoint, so it stays sealed.'
	}
];

export const JOURNEY_PATH =
	'M70 230C150 230 180 90 270 90S420 210 500 210 640 70 730 70 850 190 930 190';

export const JOURNEY_NODES = [
	{
		x: 70,
		y: 230,
		title: 'Spider-Man',
		status: 'Completed',
		summary: 'Finished. 31 hours, mostly spent swinging the long way round.'
	},
	{
		x: 270,
		y: 90,
		title: 'Detroit: Become Human',
		status: 'Completed',
		summary: 'Finished. Your branching choices are kept with the save.'
	},
	{
		x: 500,
		y: 210,
		title: 'Red Dead Redemption 2',
		status: 'Paused',
		summary: 'Paused at Chapter 3, Clemens Point.'
	},
	{
		x: 730,
		y: 70,
		title: 'Uncharted 4',
		status: 'In Progress',
		summary: 'Chapter 10, The Twelve Towers. Madagascar is waiting.'
	},
	{
		x: 930,
		y: 190,
		title: 'The Last of Us',
		status: 'Active',
		summary: 'Playing now: Tommy’s Dam.'
	}
];

export const DISCOVERY_PICKS = [
	{
		title: 'A Plague Tale: Innocence',
		reason: 'For the quiet tension of The Last of Us.',
		sky: '#24322c',
		sun: '#d9c58f'
	},
	{
		title: 'Ghost of Tsushima',
		reason: 'For the open country of Red Dead Redemption 2.',
		sky: '#6b2f45',
		sun: '#f2c29b'
	},
	{
		title: 'God of War (2018)',
		reason: 'For two people crossing a hard world together.',
		sky: '#1d3b52',
		sun: '#cfe6ee'
	},
	{
		title: 'Life is Strange',
		reason: 'For the choices Detroit left you thinking about.',
		sky: '#3b3563',
		sun: '#f0a982'
	}
];
