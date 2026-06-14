import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { join } from 'path';
import { logger } from '#helpers/ConsoleLogger';

export default class AudioVisualizer {
	constructor() {
		this.registerFonts();
	}

	registerFonts() {
		try {
			const fontPaths = [
				{
					path: join(process.cwd(), '..', '..', 'fonts'),
					context: 'trackStart',
				},
				{
					path: join(process.cwd(), 'src', 'fonts'),
					context: 'command',
				},
				{ path: join(process.cwd(), 'fonts'), context: 'root' },
				{
					path: join(process.cwd(), 'assets', 'fonts'),
					context: 'assets',
				},
			];

			let fontsRegistered = false;

			for (const fontPath of fontPaths) {
				try {
					GlobalFonts.registerFromPath(
						join(fontPath.path, 'NotoSansJP-Bold.ttf'),
						'Noto Sans JP Bold',
					);
					GlobalFonts.registerFromPath(
						join(fontPath.path, 'NotoSansJP-Regular.ttf'),
						'Noto Sans JP',
					);
					GlobalFonts.registerFromPath(
						join(fontPath.path, 'Inter-Bold.ttf'),
						'Inter Bold',
					);
					GlobalFonts.registerFromPath(
						join(fontPath.path, 'Inter-SemiBold.ttf'),
						'Inter SemiBold',
					);
					GlobalFonts.registerFromPath(
						join(fontPath.path, 'Inter-Medium.ttf'),
						'Inter Medium',
					);
					GlobalFonts.registerFromPath(
						join(fontPath.path, 'Inter-Regular.ttf'),
						'Inter',
					);

					logger.success(
						'AudioVisualizer',
						`Fonts registered successfully from: ${fontPath.path} (${fontPath.context})`,
					);
					fontsRegistered = true;
					break;
				} catch (e) {
					console.error(
						`Error while registering fonts from path: ${fontPath.path}: ${e}`,
					);
					continue;
				}
			}

			if (!fontsRegistered) {
				logger.warn(
					'AudioVisualizer',
					'Could not register custom fonts from any path. Using system defaults.',
				);
			}
		} catch (e) {
			logger.error('AudioVisualizer', 'Font registration error:', e);
		}
	}

	createTelemetryPanel(ctx, x, y, width, height) {
		ctx.save();
		ctx.fillStyle = 'rgba(12, 17, 26, 0.75)';
		ctx.fillRect(x, y, width, height);

		ctx.strokeStyle = 'rgba(0, 255, 210, 0.25)';
		ctx.lineWidth = 1;
		ctx.strokeRect(x, y, width, height);
		ctx.restore();
	}

	drawHUDBrackets(ctx, width, height) {
		ctx.save();
		ctx.strokeStyle = '#00FFD2';
		ctx.lineWidth = 2;
		const pad = 10;
		const len = 15;

		// Top-Left
		ctx.beginPath();
		ctx.moveTo(pad, pad + len);
		ctx.lineTo(pad, pad);
		ctx.lineTo(pad + len, pad);
		ctx.stroke();

		// Top-Right
		ctx.beginPath();
		ctx.moveTo(width - pad - len, pad);
		ctx.lineTo(width - pad, pad);
		ctx.lineTo(width - pad, pad + len);
		ctx.stroke();

		// Bottom-Left
		ctx.beginPath();
		ctx.moveTo(pad, height - pad - len);
		ctx.lineTo(pad, height - pad);
		ctx.lineTo(pad + len, height - pad);
		ctx.stroke();

		// Bottom-Right
		ctx.beginPath();
		ctx.moveTo(width - pad - len, height - pad);
		ctx.lineTo(width - pad, height - pad);
		ctx.lineTo(width - pad, height - pad - len);
		ctx.stroke();

		ctx.restore();
	}

	drawFrequencyBars(ctx, x, y, maxBars = 12) {
		ctx.save();
		ctx.fillStyle = 'rgba(0, 255, 210, 0.75)';
		const barWidth = 3;
		const gap = 3;
		for (let i = 0; i < maxBars; i++) {
			const height = 5 + Math.sin(i * 0.9 + Date.now() / 1000) * 14 + Math.cos(i * 0.4) * 8;
			ctx.fillRect(x + i * (barWidth + gap), y - Math.max(2, height), barWidth, Math.max(2, height));
		}
		ctx.restore();
	}

	drawTelemetryText(ctx, text, x, y, fontSize, fontFamily, color = '#ffffff') {
		ctx.save();
		ctx.font = `${fontSize}px "${fontFamily}"`;
		ctx.fillStyle = color;
		ctx.textAlign = 'left';
		ctx.textBaseline = 'middle';
		ctx.fillText(text, x, y);
		ctx.restore();
	}

	drawTelemetryProgressBar(ctx, x, y, width, height, progress) {
		ctx.save();

		// Background box
		ctx.fillStyle = 'rgba(20, 30, 45, 0.6)';
		ctx.fillRect(x, y, width, height);
		ctx.strokeStyle = 'rgba(0, 255, 210, 0.15)';
		ctx.strokeRect(x, y, width, height);

		if (progress > 0) {
			const progressWidth = width * progress;
			ctx.fillStyle = '#00FFD2';
			ctx.fillRect(x, y, progressWidth, height);

			// Pulsing playhead dot
			ctx.shadowColor = '#00FFD2';
			ctx.shadowBlur = 8;
			ctx.fillStyle = '#ffffff';
			ctx.beginPath();
			ctx.arc(x + progressWidth, y + height / 2, height / 2 + 1, 0, Math.PI * 2);
			ctx.fill();
		}

		ctx.restore();
	}

	async drawArtwork(ctx, track, x, y, size) {
		ctx.save();

		try {
			const artworkUrl = track?.info?.artworkUrl || track?.pluginInfo?.artworkUrl;
			if (artworkUrl) {
				const artwork = await loadImage(artworkUrl);

				ctx.fillStyle = 'rgba(10, 15, 25, 0.1)';
				ctx.fillRect(x, y, size, size);

				ctx.beginPath();
				ctx.rect(x, y, size, size);
				ctx.clip();
				ctx.drawImage(artwork, x, y, size, size);
			} else {
				throw new Error('No artwork URL');
			}
		} catch (e) {
			// Placeholder HUD panel for artwork
			ctx.fillStyle = 'rgba(20, 30, 45, 0.6)';
			ctx.fillRect(x, y, size, size);
			ctx.strokeStyle = 'rgba(0, 255, 210, 0.3)';
			ctx.lineWidth = 1;
			ctx.strokeRect(x, y, size, size);

			// Draw target scopes
			ctx.strokeStyle = '#00FFD2';
			ctx.lineWidth = 1;
			ctx.beginPath();
			ctx.arc(x + size / 2, y + size / 2, 20, 0, Math.PI * 2);
			ctx.moveTo(x + size / 2 - 30, y + size / 2);
			ctx.lineTo(x + size / 2 + 30, y + size / 2);
			ctx.moveTo(x + size / 2, y + size / 2 - 30);
			ctx.lineTo(x + size / 2, y + size / 2 + 30);
			ctx.stroke();
		}
		ctx.restore();

		ctx.save();
		ctx.strokeStyle = '#00FFD2';
		ctx.lineWidth = 1;
		ctx.strokeRect(x, y, size, size);
		ctx.restore();
	}

	truncateText(ctx, text, maxWidth, font, ellipsis = '...') {
		ctx.font = font;
		if (ctx.measureText(text).width <= maxWidth) {
			return text;
		}

		let truncated = text;
		while (
			ctx.measureText(truncated + ellipsis).width > maxWidth &&
			truncated.length > 0
		) {
			truncated = truncated.slice(0, -1);
		}
		return truncated + ellipsis;
	}

	formatDuration(ms) {
		if (ms === null || ms === undefined || ms < 0) return '0:00';
		const seconds = Math.floor((ms / 1000) % 60)
			.toString()
			.padStart(2, '0');
		const minutes = Math.floor((ms / (1000 * 60)) % 60).toString();
		const hours = Math.floor(ms / (1000 * 60 * 60));
		if (hours > 0) {
			return `${hours}:${minutes.padStart(2, '0')}:${seconds}`;
		}
		return `${minutes}:${seconds}`;
	}

	async createMusicCard(track, position = 0, options = {}) {
		const {
			width = 780,
			height = 260,
			margin = 30,
			artworkSize = 180,
		} = options;

		const canvas = createCanvas(width, height);
		const ctx = canvas.getContext('2d');

		const artworkX = margin;
		const artworkY = margin;
		const infoX = artworkX + artworkSize + 30;
		const contentWidth = width - infoX - margin;

		// 1. Cyber Deck Backdrop Fill
		ctx.fillStyle = '#070A0F';
		ctx.fillRect(0, 0, width, height);

		// 2. Faint Grid Lines
		ctx.strokeStyle = '#0F1520';
		ctx.lineWidth = 1;
		const gridSize = 20;
		for (let x = 0; x < width; x += gridSize) {
			ctx.beginPath();
			ctx.moveTo(x, 0);
			ctx.lineTo(x, height);
			ctx.stroke();
		}
		for (let y = 0; y < height; y += gridSize) {
			ctx.beginPath();
			ctx.moveTo(0, y);
			ctx.lineTo(width, y);
			ctx.stroke();
		}

		// 3. HUD Corner brackets
		this.drawHUDBrackets(ctx, width, height);

		// 4. Draw track artwork
		await this.drawArtwork(ctx, track, artworkX, artworkY, artworkSize);

		// 5. Draw Title Panel
		const titleY = artworkY + 10;
		const titleHeight = 35;
		this.createTelemetryPanel(ctx, infoX, titleY, contentWidth, titleHeight);

		const title = track?.info?.title || 'Unknown Title';
		const displayTitle = this.truncateText(
			ctx,
			title,
			contentWidth - 20,
			'20px "Inter Bold"',
		);
		this.drawTelemetryText(
			ctx,
			displayTitle,
			infoX + 10,
			titleY + titleHeight / 2,
			20,
			'Inter Bold',
			'#ffffff',
		);

		// 6. Draw Artist Panel
		const artistY = titleY + titleHeight + 10;
		const artistHeight = 30;
		this.createTelemetryPanel(ctx, infoX, artistY, contentWidth, artistHeight);

		const artist = track?.info?.author || 'Unknown Artist';
		const displayArtist = this.truncateText(
			ctx,
			artist,
			contentWidth - 20,
			'15px "Inter Medium"',
		);
		this.drawTelemetryText(
			ctx,
			displayArtist,
			infoX + 10,
			artistY + artistHeight / 2,
			15,
			'Inter Medium',
			'#a0b2c6',
		);

		// 7. Progress bar
		const progressY = artistY + artistHeight + 20;
		const progressBarHeight = 6;
		const progressBarWidth = contentWidth;

		const isLive = !track?.info?.duration || track.info.duration <= 0;
		const progress = isLive
			? 1
			: Math.min(position / track.info.duration, 1);

		this.drawTelemetryProgressBar(
			ctx,
			infoX,
			progressY,
			progressBarWidth,
			progressBarHeight,
			progress,
		);

		// Time markers
		const timeY = progressY + 15;
		const currentTime = this.formatDuration(position);
		const totalTime = isLive
			? 'LIVE'
			: this.formatDuration(track?.info?.duration || 0);

		ctx.fillStyle = '#658099';
		ctx.font = '12px "Inter Medium"';
		ctx.textAlign = 'left';
		ctx.fillText(currentTime, infoX, timeY + 2);
		ctx.textAlign = 'right';
		ctx.fillText(totalTime, infoX + progressBarWidth, timeY + 2);

		// 8. Diagnostic Panel at bottom
		const bottomY = height - 25;
		const source = (track?.info?.sourceName || 'Unknown').toUpperCase();

		// Draw small frequency signal waveform visualizer
		this.drawFrequencyBars(ctx, infoX, bottomY + 2, 8);

		// Draw specs/telemetry text
		const telemetrySpecs = `SYS_CLK: ${new Date().toLocaleTimeString()} | BITRATE: 320KBPS | SRC: ${source}`;
		this.drawTelemetryText(
			ctx,
			telemetrySpecs,
			infoX + 60,
			bottomY,
			11,
			'Inter SemiBold',
			'#00FFD2',
		);

		// Bottom right brand logo
		ctx.save();
		ctx.textAlign = 'right';
		ctx.textBaseline = 'middle';
		ctx.fillStyle = '#658099';
		ctx.font = '13px "Inter SemiBold"';
		ctx.fillText('NAPSTER TELEMETRY', width - margin - 5, bottomY);
		ctx.restore();

		return canvas.toBuffer('image/png');
	}
}
