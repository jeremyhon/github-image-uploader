import { Command } from "commander"
import { chromium } from "playwright"
import fs from "node:fs/promises"
import path from "node:path"

const DEFAULT_STATE_PATH = ".cache/gh-attach-state.json"
const DEFAULT_TIMEOUT_MS = 120000
const DEFAULT_DOCTOR_TIMEOUT_MS = 10000
const DEFAULT_USER_AGENT =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

type LoginOptions = {
	pr: string
	statePath: string
	timeoutMs: number
}

type UploadOptions = {
	pr: string
	file: string
	statePath: string
	timeoutMs: number
	format: "markdown" | "url"
	repositoryId?: string
	policyUrl?: string
}

type DoctorOptions = {
	timeoutMs: number
}

type StorageState = {
	cookies?: Array<{
		name: string
		value: string
		domain?: string
		path?: string
		expires?: number
	}>
}

const pathExists = async (targetPath: string) => {
	try {
		await fs.access(targetPath)
		return true
	} catch {
		return false
	}
}

const resolveStatePath = (statePath?: string) => {
	const target = statePath ?? DEFAULT_STATE_PATH
	return path.resolve(target)
}

const ensureFile = async (filePath: string) => {
	const resolvedPath = path.resolve(filePath)
	const stat = await fs.stat(resolvedPath)

	if (!stat.isFile()) {
		throw new Error(`File path is not a file: ${resolvedPath}`)
	}

	return { resolvedPath, stat }
}

const loadStorageState = async (statePath: string) => {
	if (!(await pathExists(statePath))) {
		throw new Error(
			`State file not found at ${statePath}. Run the login command first.`,
		)
	}

	const raw = await fs.readFile(statePath, "utf8")
	return JSON.parse(raw) as StorageState
}

const buildCookieHeader = (state: StorageState) => {
	const nowSeconds = Date.now() / 1000
	const cookies = (state.cookies ?? []).filter((cookie) => {
		const domain = cookie.domain ?? ""
		const isGithub = domain === "github.com" || domain.endsWith(".github.com")
		const expires = cookie.expires ?? -1
		const isValid = expires === -1 || expires > nowSeconds

		return isGithub && isValid
	})

	if (cookies.length === 0) {
		throw new Error(
			"No valid GitHub cookies found in state file. Run login again.",
		)
	}

	return cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ")
}

const extractRepositoryId = (html: string) => {
	const match = html.match(
		/name="octolytics-dimension-repository_id" content="(\d+)"/,
	)

	return match?.[1]
}

const extractCsrfToken = (html: string) => {
	const metaMatch = html.match(/name="csrf-token" content="([^"]+)"/)
	if (metaMatch?.[1]) {
		return metaMatch[1]
	}

	const uploadCsrfMatch =
		html.match(
			/class="[^"]*js-data-upload-policy-url-csrf[^"]*"[^>]*value="([^"]+)"/,
		) ??
		html.match(
			/value="([^"]+)"[^>]*class="[^"]*js-data-upload-policy-url-csrf[^"]*"/,
		)
	if (uploadCsrfMatch?.[1]) {
		return uploadCsrfMatch[1]
	}

	const inputMatch = html.match(
		/name="authenticity_token" value="([^"]+)"/,
	)
	return inputMatch?.[1]
}

const extractPolicyUrl = (html: string) => {
	const match = html.match(/data-upload-policy-url="([^"]+)"/)
	return match?.[1] ?? "/upload/policies/assets"
}

const resolveGithubUrl = (value: string) => {
	if (value.startsWith("http://") || value.startsWith("https://")) {
		return value
	}

	return `https://github.com${value.startsWith("/") ? "" : "/"}${value}`
}

const fetchWithTimeout = async (
	url: string,
	init: RequestInit,
	timeoutMs: number,
) => {
	const controller = new AbortController()
	const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

	try {
		return await fetch(url, { ...init, signal: controller.signal })
	} finally {
		clearTimeout(timeoutId)
	}
}

const requestHtml = async (url: string, cookieHeader: string, timeoutMs: number) => {
	const response = await fetchWithTimeout(
		url,
		{
			method: "GET",
			headers: {
				accept: "text/html",
				cookie: cookieHeader,
				"user-agent": DEFAULT_USER_AGENT,
			},
		},
		timeoutMs,
	)

	if (!response.ok) {
		throw new Error(`Failed to fetch PR page (${response.status})`)
	}

	return response.text()
}

type UploadPolicyResponse = {
	upload_url?: string
	uploadUrl?: string
	form?: Record<string, string>
	fields?: Record<string, string>
	asset_url?: string
	asset?: { href?: string; url?: string }
	asset_upload_url?: string
	assetUploadUrl?: string
	method?: string
}

const resolveUploadUrl = (policy: UploadPolicyResponse) => {
	return policy.upload_url ?? policy.uploadUrl
}

const resolveAssetUrl = (policy: UploadPolicyResponse) => {
	return (
		policy.asset_url ??
		policy.asset?.href ??
		policy.asset?.url ??
		policy.asset_upload_url ??
		policy.assetUploadUrl
	)
}

const resolveFormFields = (policy: UploadPolicyResponse) => {
	return policy.form ?? policy.fields ?? {}
}

const requestUploadPolicy = async (params: {
	policyUrl: string
	csrfToken: string
	cookieHeader: string
	referer: string
	repositoryId: string
	fileName: string
	fileSize: number
	contentType: string
	timeoutMs: number
}) => {
	const body = new URLSearchParams({
		name: params.fileName,
		size: String(params.fileSize),
		content_type: params.contentType,
		repository_id: params.repositoryId,
		upload_type: "gfm",
		authenticity_token: params.csrfToken,
	})

	const response = await fetchWithTimeout(
		params.policyUrl,
		{
			method: "POST",
			headers: {
				accept: "application/json",
				"content-type": "application/x-www-form-urlencoded",
				cookie: params.cookieHeader,
				"x-requested-with": "XMLHttpRequest",
				referer: params.referer,
				origin: "https://github.com",
				"user-agent": DEFAULT_USER_AGENT,
			},
			body,
		},
		params.timeoutMs,
	)

	if (!response.ok) {
		const body = await response.text()
		throw new Error(
			`Upload policy request failed (${response.status}): ${body.slice(0, 500)}`,
		)
	}

	return (await response.json()) as UploadPolicyResponse
}

const uploadToStorage = async (params: {
	policy: UploadPolicyResponse
	filePath: string
	timeoutMs: number
}) => {
	const uploadUrl = resolveUploadUrl(params.policy)
	if (!uploadUrl) {
		throw new Error("Upload policy response missing upload URL")
	}

	const form = new FormData()
	const fields = resolveFormFields(params.policy)
	for (const [key, value] of Object.entries(fields)) {
		if (value === undefined || value === null) {
			continue
		}
		form.append(key, String(value))
	}

	const file = Bun.file(params.filePath)
	form.append("file", file)

	const method = params.policy.method?.toUpperCase() || "POST"
	const response = await fetchWithTimeout(
		uploadUrl,
		{
			method,
			body: form,
		},
		params.timeoutMs,
	)

	if (!response.ok) {
		const body = await response.text()
		throw new Error(
			`Upload to storage failed (${response.status}): ${body.slice(0, 500)}`,
		)
	}
}

const formatOutput = (format: "markdown" | "url", url: string, filePath: string) => {
	if (format === "url") {
		return url
	}

	const altText = path.basename(filePath)
	return `![${altText}](${url})`
}

const runLogin = async (options: LoginOptions) => {
	const statePath = resolveStatePath(options.statePath)
	await fs.mkdir(path.dirname(statePath), { recursive: true })

	const browser = await chromium.launch({ headless: false })
	const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
	const page = await context.newPage()

	try {
		await page.goto(options.pr, { waitUntil: "domcontentloaded" })
		console.log("Log in if prompted. Waiting for the PR comment box...")

		await page.locator("#new_comment_field").waitFor({
			timeout: options.timeoutMs,
		})

		await context.storageState({ path: statePath })
		console.log(`Saved session state to ${statePath}`)
	} finally {
		await browser.close()
	}
}

const runUpload = async (options: UploadOptions) => {
	const statePath = resolveStatePath(options.statePath)
	const { resolvedPath, stat } = await ensureFile(options.file)
	const state = await loadStorageState(statePath)
	const cookieHeader = buildCookieHeader(state)
	const html = await requestHtml(options.pr, cookieHeader, options.timeoutMs)
	const repositoryId = options.repositoryId ?? extractRepositoryId(html)

	if (!repositoryId) {
		throw new Error("Unable to determine repository_id from PR HTML")
	}

	const csrfToken = extractCsrfToken(html)
	if (!csrfToken) {
		throw new Error("Unable to find CSRF token. Is the session still valid?")
	}

	const policyUrl = resolveGithubUrl(
		options.policyUrl ?? extractPolicyUrl(html),
	)

	const file = Bun.file(resolvedPath)
	const contentType = file.type || "application/octet-stream"

	const policy = await requestUploadPolicy({
		policyUrl,
		csrfToken,
		cookieHeader,
		referer: options.pr,
		repositoryId,
		fileName: path.basename(resolvedPath),
		fileSize: stat.size,
		contentType,
		timeoutMs: options.timeoutMs,
	})

	await uploadToStorage({
		policy,
		filePath: resolvedPath,
		timeoutMs: options.timeoutMs,
	})

	const assetUrl = resolveAssetUrl(policy)
	if (!assetUrl) {
		throw new Error("Upload policy response missing asset URL")
	}

	console.log(formatOutput(options.format, assetUrl, resolvedPath))
}

const runDoctor = async (options: DoctorOptions) => {
	const executablePath = chromium.executablePath()
	console.log(`Playwright Chromium executable: ${executablePath}`)

	if (!(await pathExists(executablePath))) {
		throw new Error(
			[
				"Playwright Chromium is not installed.",
				"Install it with `bunx playwright install chromium` and run `doctor` again.",
			].join(" "),
		)
	}

	let browser

	try {
		browser = await chromium.launch({
			headless: true,
			timeout: options.timeoutMs,
		})
		console.log("Browser check passed: Playwright Chromium launched successfully.")
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error)
		throw new Error(`Browser check failed: ${message}`)
	} finally {
		await browser?.close()
	}
}

const program = new Command()

program
	.name("github-image-uploader")
	.description(
		"Upload PR comment attachments using a saved GitHub session state",
	)

program
	.command("login")
	.requiredOption("--pr <url>", "Pull request URL to open for login")
	.option(
		"--state-path <path>",
		"Where to store the session state",
		DEFAULT_STATE_PATH,
	)
	.option(
		"--timeout-ms <number>",
		"Timeout in milliseconds for login",
		`${DEFAULT_TIMEOUT_MS}`,
	)
	.action(async (rawOptions) => {
		const options: LoginOptions = {
			pr: rawOptions.pr,
			statePath: rawOptions.statePath,
			timeoutMs: Number(rawOptions.timeoutMs) || DEFAULT_TIMEOUT_MS,
		}

		await runLogin(options)
	})

program
	.command("upload")
	.requiredOption("--pr <url>", "Pull request URL")
	.requiredOption("--file <path>", "Path to the image file")
	.option(
		"--state-path <path>",
		"Path to the saved session state",
		DEFAULT_STATE_PATH,
	)
	.option(
		"--timeout-ms <number>",
		"Timeout in milliseconds for uploads",
		`${DEFAULT_TIMEOUT_MS}`,
	)
	.option("--format <format>", "Output format: markdown|url", "markdown")
	.option(
		"--repository-id <id>",
		"Override repository_id if detection fails",
	)
	.option(
		"--policy-url <url>",
		"Override upload policy URL if detection fails",
	)
	.action(async (rawOptions) => {
		const options: UploadOptions = {
			pr: rawOptions.pr,
			file: rawOptions.file,
			statePath: rawOptions.statePath,
			timeoutMs: Number(rawOptions.timeoutMs) || DEFAULT_TIMEOUT_MS,
			format: rawOptions.format === "url" ? "url" : "markdown",
			repositoryId: rawOptions.repositoryId,
			policyUrl: rawOptions.policyUrl,
		}

		await runUpload(options)
	})

program
	.command("doctor")
	.description("Check whether the login browser dependency is available")
	.option(
		"--timeout-ms <number>",
		"Timeout in milliseconds for launching the browser check",
		`${DEFAULT_DOCTOR_TIMEOUT_MS}`,
	)
	.action(async (rawOptions) => {
		const options: DoctorOptions = {
			timeoutMs: Number(rawOptions.timeoutMs) || DEFAULT_DOCTOR_TIMEOUT_MS,
		}

		await runDoctor(options)
	})

program.parseAsync(process.argv).catch((error) => {
	console.error(error instanceof Error ? error.message : error)
	process.exitCode = 1
})
