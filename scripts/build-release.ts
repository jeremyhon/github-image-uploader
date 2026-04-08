import fs from "node:fs/promises"
import path from "node:path"

const entrypoint = path.resolve("src/index.ts")
const outputDir = path.resolve("dist")

const targets = [
	{
		target: "bun-darwin-arm64",
		fileName: "github-image-uploader-darwin-arm64",
	},
	{
		target: "bun-darwin-x64",
		fileName: "github-image-uploader-darwin-x64",
	},
	{
		target: "bun-linux-x64",
		fileName: "github-image-uploader-linux-x64",
	},
	{
		target: "bun-windows-x64",
		fileName: "github-image-uploader-windows-x64.exe",
	},
] as const

const externalModules = ["electron", "chromium-bidi", "chromium-bidi/*"] as const

await fs.rm(outputDir, { recursive: true, force: true })
await fs.mkdir(outputDir, { recursive: true })

for (const { target, fileName } of targets) {
	const outfile = path.join(outputDir, fileName)

	console.log(`Building ${fileName} (${target})...`)
	const result = Bun.spawnSync(
		[
			"bun",
			"build",
			"--compile",
			`--target=${target}`,
			...externalModules.flatMap((moduleName) => ["--external", moduleName]),
			entrypoint,
			"--outfile",
			outfile,
		],
		{
			stdio: ["inherit", "inherit", "inherit"],
		},
	)

	if (result.exitCode !== 0) {
		process.exit(result.exitCode)
	}
}

console.log(`Built release artifacts in ${outputDir}`)
