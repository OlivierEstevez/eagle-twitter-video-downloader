eagle.onPluginCreate(async (plugin) => {
	updateTheme();
	console.log('eagle.onPluginCreate');
	console.log(plugin);

	const urlInput = document.getElementById("twitterUrl");
	urlInput.focus();
	urlInput.addEventListener('input', clearError);
	urlInput.addEventListener('paste', (e) => {
		const text = (e.clipboardData || window.clipboardData).getData('text').trim();
		if (text && !twitterRegex.test(text)) {
			setTimeout(() => returnError('Please enter a valid Twitter/X URL'), 0);
		}
	});

	document.getElementById("closeButton").addEventListener("click", () => {
		window.close()
	})

	const mainView = document.getElementById('mainView');
	const pickerView = document.getElementById('pickerView');
	const settingsOverlay = document.getElementById('settingsOverlay');

	const toggleSettings = () => {
		const isOpen = settingsOverlay.classList.toggle('open');
		mainView.style.display = isOpen ? 'none' : '';
		pickerView.style.display = isOpen ? 'none' : '';
	};

	document.addEventListener("keydown", (e) => {
		if (e.key === "Escape") {
			if (settingsOverlay.classList.contains('open')) {
				toggleSettings();
			} else if (!pickerView.hidden) {
				closePicker();
			} else {
				window.close();
			}
		}
	})

	document.getElementById('pickerDownload').addEventListener('click', downloadSelected);

	document.getElementById('settingsButton').addEventListener('click', toggleSettings);

	document.getElementById('clipboardButton').addEventListener('click', pasteClipboardToInput);

	const saveToCurrentFolderCheckbox = document.getElementById('saveToCurrentFolder');
	saveToCurrentFolderCheckbox.checked = localStorage.getItem('saveToCurrentFolder') === 'true';
	saveToCurrentFolderCheckbox.addEventListener('change', () => {
		localStorage.setItem('saveToCurrentFolder', saveToCurrentFolderCheckbox.checked);
	});

	const autoCloseCheckbox = document.getElementById('autoClose');
	autoCloseCheckbox.checked = localStorage.getItem('autoClose') === 'true';
	autoCloseCheckbox.addEventListener('change', () => {
		localStorage.setItem('autoClose', autoCloseCheckbox.checked);
	});

	document.getElementById('downloadForm').addEventListener('submit', async (e) => {
		e.preventDefault();
		await downloadAndImport();
});
});

eagle.onThemeChanged(() => {
	updateTheme();
});

async function updateTheme() {
	const THEME_SUPPORT = {
		AUTO: eagle.app.isDarkColors() ? 'gray' : 'light',
		LIGHT: 'light',
		LIGHTGRAY: 'lightgray',
		GRAY: 'gray',
		DARK: 'dark',
		BLUE: 'blue',
		PURPLE: 'purple',
	};

	const theme = eagle.app.theme.toUpperCase();
	const themeName = THEME_SUPPORT[theme] ?? 'dark';
	const htmlEl = document.querySelector('html');

	htmlEl.classList.add('no-transition');
	htmlEl.setAttribute('theme', themeName);
	htmlEl.setAttribute('platform', eagle.app.platform);
	htmlEl.classList.remove('no-transition');
	htmlEl.style.visibility = 'visible';
}

const twitterRegex = /^https?:\/\/(www\.)?(twitter|x)\.com\/\w+\/status\/\d+/i;

const clearError = () => {
	const statusEl = document.getElementById('status');
	const urlInput = document.getElementById('twitterUrl');
	statusEl.textContent = '';
	statusEl.classList.remove('error');
	urlInput.classList.remove('error');
}

const returnError = (message) => {
	const statusEl = document.getElementById('status');
	const urlInput = document.getElementById('twitterUrl');
	statusEl.textContent = message;
	statusEl.classList.add('error');
	urlInput.classList.add('error');
}

async function pasteClipboardToInput() {
	const urlInput = document.getElementById('twitterUrl');

	try {
		const text = await eagle.clipboard.readText();
		const value = text.trim();

		if (!value) {
			returnError('Clipboard is empty');
			urlInput.focus();
			return;
		}

		urlInput.value = value;

		if (!twitterRegex.test(value)) {
			returnError('Please enter a valid Twitter/X URL');
		} else {
			clearError();
		}

		urlInput.focus();
	} catch (error) {
		returnError('Could not read clipboard');
		console.error('Clipboard error:', error);
	}
}

async function downloadAndImport() {
	const statusEl = document.getElementById('status');
	const urlInput = document.getElementById('twitterUrl');
	const url = urlInput.value.trim();

	// Check if URL is specifically from Twitter/X
	if (!url) {
		statusEl.textContent = 'Please enter a Twitter/X video URL';
		return;
	}

	if (!twitterRegex.test(url)) {
		returnError('Please enter a valid Twitter/X URL');
		return;
	}

	try {
			statusEl.textContent = 'Fetching video information...';

			const response = await fetch('https://eagle-twitter-video-api.vercel.app/api/extract', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ url })
			});

			const data = await response.json();

			if (!response.ok) {
				const ERROR_MESSAGES = {
					NO_VIDEO: 'This tweet does not contain a video',
					UNSUPPORTED: 'This type of content is not supported',
					UNAVAILABLE: 'This tweet is private or unavailable',
					RATE_LIMITED: 'Service is temporarily busy, please try again later',
				};
				returnError(ERROR_MESSAGES[data.code] || 'Something went wrong, please try again');
				return;
			}

			const caption = data.caption
				?.replace(/https?:\/\/\S+/gi, '')
				.replace(/\s{2,}/g, ' ')
				.trim();

			// Older API responses only have video_url
			const videos = data.videos?.length ? data.videos : [{ video_url: data.video_url }];

			if (videos.length > 1) {
				statusEl.textContent = '';
				openPicker({
					url,
					caption,
					videos: videos.map((video, i) => ({ ...video, number: i + 1 })),
				});
				return;
			}

			await importVideos({ url, caption, videos });

	} catch (error) {
			returnError('Could not connect to the server, please try again');
			console.error('Error:', error);
	}
}

// Download currently being picked in the multi-video picker
let pendingDownload = null;

function openPicker(download) {
	pendingDownload = download;

	const thumbs = document.getElementById('pickerThumbs');
	thumbs.replaceChildren(...download.videos.map(createThumb));
	updatePickerButton();

	document.getElementById('mainView').hidden = true;
	document.getElementById('pickerView').hidden = false;
	thumbs.querySelector('input')?.focus();
}

function closePicker() {
	pendingDownload = null;
	document.getElementById('pickerView').hidden = true;
	document.getElementById('mainView').hidden = false;
	document.getElementById('twitterUrl').focus();
}

function createThumb(video) {
	const label = document.createElement('label');
	label.className = 'thumb';
	label.title = `Video ${video.number}`;

	const input = document.createElement('input');
	input.type = 'checkbox';
	input.checked = true;
	input.value = video.number;
	input.setAttribute('aria-label', `Video ${video.number}`);
	input.addEventListener('change', updatePickerButton);

	const frame = document.createElement('span');
	frame.className = 'thumb-frame';

	if (video.thumbnail) {
		const img = document.createElement('img');
		img.src = video.thumbnail;
		img.alt = '';
		img.draggable = false;
		frame.append(img);
	}

	const check = document.createElement('span');
	check.className = 'thumb-check';

	const index = document.createElement('span');
	index.className = 'thumb-index';
	index.textContent = video.number;

	frame.append(check, index);
	label.append(input, frame);
	return label;
}

function getSelectedVideos() {
	const checked = document.querySelectorAll('#pickerThumbs input:checked');
	const numbers = new Set([...checked].map((input) => Number(input.value)));
	return pendingDownload.videos.filter((video) => numbers.has(video.number));
}

function updatePickerButton() {
	const count = getSelectedVideos().length;
	const button = document.getElementById('pickerDownload');
	button.disabled = count === 0;
	button.querySelector('span').textContent = count > 0 ? `Download ${count}` : 'Download';
}

async function downloadSelected() {
	const download = { ...pendingDownload, videos: getSelectedVideos() };
	if (download.videos.length === 0) return;

	closePicker();

	try {
		await importVideos(download);
	} catch (error) {
		returnError('Could not import the videos, please try again');
		console.error('Error:', error);
	}
}

async function importVideos({ url, caption, videos }) {
	const statusEl = document.getElementById('status');
	const urlInput = document.getElementById('twitterUrl');
	const name = caption || "Twitter Video";

	const options = {
		website: url,
		tags: ["twitter"],
	};

	if (localStorage.getItem('saveToCurrentFolder') === 'true') {
		const selectedFolders = await eagle.folder.getSelected();
		if (selectedFolders.length > 0) {
			options.folders = [selectedFolders[0].id];
		}
	}

	for (const [i, video] of videos.entries()) {
		statusEl.textContent = videos.length > 1
			? `Downloading video ${i + 1} of ${videos.length}...`
			: 'Downloading video...';

		await eagle.item.addFromURL(video.video_url, {
			...options,
			name: video.number ? `${name} #${video.number}` : name,
		});
	}

	statusEl.textContent = videos.length > 1
		? `${videos.length} videos imported successfully!`
		: 'Video imported successfully!';
	urlInput.value = '';

	if (localStorage.getItem('autoClose') === 'true') {
		setTimeout(() => window.close(), 1000);
	}
}
