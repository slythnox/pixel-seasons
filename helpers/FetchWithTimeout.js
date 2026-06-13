export class ApiRequestError extends Error {
	constructor(message, options = {}) {
		super(message);
		this.name = 'ApiRequestError';
		this.url = options.url;
		this.status = options.status;
		this.statusText = options.statusText;
		this.code = options.code;
		this.cause = options.cause;
		this.body = options.body;
	}
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_RETRIES = 0;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function shouldRetry(error) {
	if (error?.name === 'AbortError') return true;
	if (error instanceof ApiRequestError) {
		return error.status === 429 || error.status >= 500;
	}
	return true;
}

async function readErrorBody(response) {
	try {
		const text = await response.text();
		return text.slice(0, 1_000);
	} catch (err) {
		// Body read failed (e.g. stream already consumed). Non-fatal — we still
		// have the HTTP status to work with.  Surface at debug level only.
		// logger is injected per-call so may be null in test contexts.
		return null;
	}
}

export async function fetchWithTimeout(url, options = {}) {
	const {
		timeoutMs = DEFAULT_TIMEOUT_MS,
		retries = DEFAULT_RETRIES,
		retryDelayMs = 250,
		fetchImpl = globalThis.fetch,
		logger = null,
		...fetchOptions
	} = options;

	if (typeof fetchImpl !== 'function') {
		throw new ApiRequestError('No fetch implementation available', { url, code: 'NO_FETCH' });
	}

	let lastError;
	for (let attempt = 0; attempt <= retries; attempt++) {
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), timeoutMs);
		timeout.unref?.();

		try {
			const response = await fetchImpl(url, {
				...fetchOptions,
				signal: fetchOptions.signal ?? controller.signal,
			});

			if (!response.ok) {
				throw new ApiRequestError(
					`HTTP ${response.status} ${response.statusText}`.trim(),
					{
						url,
						status: response.status,
						statusText: response.statusText,
						body: await readErrorBody(response),
					},
				);
			}

			return response;
		} catch (error) {
			lastError = error?.name === 'AbortError'
				? new ApiRequestError(`Request timed out after ${timeoutMs}ms`, { url, code: 'TIMEOUT', cause: error })
				: error;

			if (attempt >= retries || !shouldRetry(lastError)) break;

			logger?.warn?.(
				'FetchWithTimeout',
				`Retrying request ${attempt + 1}/${retries} after failure: ${lastError.message}`,
			);
			await wait(retryDelayMs * (attempt + 1));
		} finally {
			clearTimeout(timeout);
		}
	}

	if (lastError instanceof ApiRequestError) throw lastError;
	throw new ApiRequestError(lastError?.message || 'Request failed', { url, cause: lastError });
}

export async function fetchJson(url, options = {}) {
	const response = await fetchWithTimeout(url, options);
	try {
		return await response.json();
	} catch (error) {
		throw new ApiRequestError('Failed to parse JSON response', { url, code: 'BAD_JSON', cause: error });
	}
}
