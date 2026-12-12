import { once } from "node:events";

/** Use the fixture's dedicated distDir; never rebuild the developer's preview. */
export async function launchFixtureNext(start, name, root, env, port) {
  if (process.env.V4_BROWSER_PRODUCTION === "1") {
    const build = start(`${name}-build`, ["node_modules/next/dist/bin/next", "build", "--webpack"], root, env);
    const [code] = await once(build, "exit");
    if (code !== 0) throw new Error(`Fixture production build failed: ${build.log.slice(-5000)}`);
    return start(name, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", port], root, env);
  }
  return start(name, ["node_modules/next/dist/bin/next", "dev", "--webpack", "--hostname", "127.0.0.1", "--port", port], root, env);
}
