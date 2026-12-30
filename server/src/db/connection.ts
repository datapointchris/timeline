// The Postgres login a process reads from its environment. The server takes these five variables from the app
// role's Secret, and the migrate Job from the owner's, so either login works here unchanged.
const VARIABLES = ['POSTGRES_HOST', 'POSTGRES_PORT', 'POSTGRES_USERNAME', 'POSTGRES_PASSWORD', 'POSTGRES_DB'] as const

export interface Connection {
  host: string
  port: number
  user: string
  password: string
  database: string
}

/** The node-postgres connection the five POSTGRES_* variables name, or a refusal naming each one unset. */
export function connectionFromEnvironment(environment: Record<string, string | undefined>): Connection {
  const missing = VARIABLES.filter((name) => !environment[name])
  if (missing.length > 0) {
    const verb = missing.length === 1 ? 'is' : 'are'
    throw new Error(`timeline reads its database login from ${VARIABLES.join(', ')}, and ${missing.join(', ')} ${verb} unset`)
  }
  const port = Number(environment.POSTGRES_PORT)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`POSTGRES_PORT is ${environment.POSTGRES_PORT}, which is no TCP port`)
  }
  return {
    host: environment.POSTGRES_HOST as string,
    port,
    user: environment.POSTGRES_USERNAME as string,
    password: environment.POSTGRES_PASSWORD as string,
    database: environment.POSTGRES_DB as string,
  }
}
