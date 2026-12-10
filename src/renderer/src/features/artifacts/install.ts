// Comandos de instalação, URLs de registro e instruções de "Conectar ao feed" por ferramenta.
import { protocolGroup, type Feed, type FeedPackage, type ProtocolGroup } from './api'

export interface InstallSnippet {
  title: string
  code: string
}

/** URL base do feed (escopo de projeto inclui o nome do projeto). */
export function feedBase(org: string, project: string | undefined, feedName: string): string {
  return 'https://pkgs.dev.azure.com/' + org + '/' + (project ? project + '/' : '') + '_packaging/' + feedName
}

export const feedProject = (feed: Feed): string | undefined => (feed.scope.kind === 'project' ? feed.scope.project : undefined)

/** Snippets de instalação para a versão escolhida. */
export function installSnippets(args: { org: string; feed: Feed; pkg: FeedPackage; version: string }): InstallSnippet[] {
  const { org, feed, pkg, version } = args
  const project = feedProject(feed)
  const proto: ProtocolGroup = protocolGroup(pkg.protocolType)
  const base = feedBase(org, project, feed.name)
  switch (proto) {
    case 'nuget':
      return [
        { title: 'Comando', code: 'dotnet add package ' + pkg.name + ' --version ' + version },
        { title: 'Fonte (nuget.config)', code: base + '/nuget/v3/index.json' }
      ]
    case 'npm':
      return [
        { title: 'Comando', code: 'npm install ' + pkg.name + '@' + version },
        { title: '.npmrc', code: 'registry=' + base + '/npm/registry/' }
      ]
    case 'pypi':
      return [
        { title: 'Comando', code: 'pip install ' + pkg.name + '==' + version + ' --index-url ' + base + '/pypi/simple/' },
        { title: 'Índice', code: base + '/pypi/simple/' }
      ]
    case 'maven': {
      const [group, artifact] = pkg.name.includes(':') ? pkg.name.split(':') : ['', pkg.name]
      return [
        {
          title: 'Dependência (pom.xml)',
          code: '<dependency>\n  <groupId>' + group + '</groupId>\n  <artifactId>' + artifact + '</artifactId>\n  <version>' + version + '</version>\n</dependency>'
        },
        { title: 'Repositório (settings.xml / pom.xml)', code: base + '/maven/v1' }
      ]
    }
    case 'cargo':
      return [
        { title: 'Comando', code: 'cargo add ' + pkg.name + '@' + version + ' --registry ' + feed.name },
        { title: 'Registro (.cargo/config.toml)', code: '[registries.' + feed.name + ']\nindex = "sparse+' + base + '/Cargo/index/"' }
      ]
    case 'upack':
      return [
        {
          title: 'Azure CLI',
          code:
            'az artifacts universal download --organization https://dev.azure.com/' +
            org +
            (project ? ' --project "' + project + '" --scope project' : '') +
            ' --feed ' +
            feed.name +
            ' --name ' +
            pkg.name +
            ' --version ' +
            version +
            ' --path .'
        }
      ]
    default:
      return []
  }
}

export interface ConnectStep {
  title: string
  /** Texto de apoio antes do bloco. */
  text?: string
  code?: string
}

export interface ConnectTool {
  key: string
  label: string
  /** Protocolo do ícone. */
  protocol: ProtocolGroup
  steps: (org: string, feed: Feed) => ConnectStep[]
}

const projArgs = (feed: Feed) => {
  const p = feedProject(feed)
  return p ? ' --project "' + p + '" --scope project' : ''
}

/** Ferramentas da página "Conectar ao feed", na ordem do portal. */
export const CONNECT_TOOLS: ConnectTool[] = [
  {
    key: 'nuget',
    label: 'NuGet.exe',
    protocol: 'nuget',
    steps: (org, feed) => {
      const url = feedBase(org, feedProject(feed), feed.name) + '/nuget/v3/index.json'
      return [
        { title: '1. Instale o provedor de credenciais', text: 'Baixe e instale o Azure Artifacts Credential Provider (necessário para autenticar).', code: 'iex "& { $(irm https://aka.ms/install-artifacts-credprovider.ps1) }"' },
        { title: '2. Adicione o feed como fonte', code: 'nuget sources add -Name "' + feed.name + '" -Source "' + url + '"' },
        { title: 'Ou use um nuget.config na raiz do projeto', code: '<?xml version="1.0" encoding="utf-8"?>\n<configuration>\n  <packageSources>\n    <clear />\n    <add key="' + feed.name + '" value="' + url + '" />\n  </packageSources>\n</configuration>' },
        { title: '3. Instale um pacote', code: 'nuget install <NOME_DO_PACOTE> -Source "' + feed.name + '"' }
      ]
    }
  },
  {
    key: 'dotnet',
    label: 'dotnet',
    protocol: 'nuget',
    steps: (org, feed) => {
      const url = feedBase(org, feedProject(feed), feed.name) + '/nuget/v3/index.json'
      return [
        { title: '1. Instale o provedor de credenciais', code: 'iex "& { $(irm https://aka.ms/install-artifacts-credprovider.ps1) }"' },
        { title: '2. Adicione o feed ao nuget.config', code: '<?xml version="1.0" encoding="utf-8"?>\n<configuration>\n  <packageSources>\n    <clear />\n    <add key="' + feed.name + '" value="' + url + '" />\n  </packageSources>\n</configuration>' },
        { title: '3. Restaure e instale', code: 'dotnet restore --interactive\ndotnet add package <NOME_DO_PACOTE> --source "' + feed.name + '"' },
        { title: 'Publicar um pacote', code: 'dotnet nuget push --source "' + feed.name + '" --api-key az <ARQUIVO>.nupkg' }
      ]
    }
  },
  {
    key: 'npm',
    label: 'npm',
    protocol: 'npm',
    steps: (org, feed) => {
      const reg = feedBase(org, feedProject(feed), feed.name) + '/npm/registry/'
      return [
        { title: '1. Instale o vsts-npm-auth (Windows) ou use o token do Azure CLI', code: 'npm install -g vsts-npm-auth' },
        { title: '2. Crie ou edite o .npmrc na raiz do projeto', code: 'registry=' + reg + '\nalways-auth=true' },
        { title: '3. Autentique', code: 'vsts-npm-auth -config .npmrc' },
        { title: '4. Instale um pacote', code: 'npm install <NOME_DO_PACOTE>' },
        { title: 'Publicar um pacote', code: 'npm publish' }
      ]
    }
  },
  {
    key: 'maven',
    label: 'Maven',
    protocol: 'maven',
    steps: (org, feed) => {
      const url = feedBase(org, feedProject(feed), feed.name) + '/maven/v1'
      return [
        { title: '1. Adicione o repositório ao pom.xml', code: '<repositories>\n  <repository>\n    <id>' + feed.name + '</id>\n    <url>' + url + '</url>\n    <releases><enabled>true</enabled></releases>\n    <snapshots><enabled>true</enabled></snapshots>\n  </repository>\n</repositories>\n<distributionManagement>\n  <repository>\n    <id>' + feed.name + '</id>\n    <url>' + url + '</url>\n  </repository>\n</distributionManagement>' },
        { title: '2. Adicione as credenciais ao settings.xml (~/.m2)', text: 'Use um Personal Access Token com escopo Packaging (leitura e gravação) como senha.', code: '<servers>\n  <server>\n    <id>' + feed.name + '</id>\n    <username>' + org + '</username>\n    <password>[PERSONAL_ACCESS_TOKEN]</password>\n  </server>\n</servers>' },
        { title: '3. Resolva ou publique', code: 'mvn install\nmvn deploy' }
      ]
    }
  },
  {
    key: 'gradle',
    label: 'Gradle',
    protocol: 'maven',
    steps: (org, feed) => {
      const url = feedBase(org, feedProject(feed), feed.name) + '/maven/v1'
      return [
        {
          title: '1. Adicione o repositório ao build.gradle',
          code: 'repositories {\n    maven {\n        url \'' + url + '\'\n        name \'' + feed.name + '\'\n        credentials(PasswordCredentials)\n        authentication {\n            basic(BasicAuthentication)\n        }\n    }\n}'
        },
        { title: '2. Adicione as credenciais ao gradle.properties (~/.gradle)', text: 'Use um Personal Access Token com escopo Packaging como senha.', code: feed.name + 'Username=' + org + '\n' + feed.name + 'Password=[PERSONAL_ACCESS_TOKEN]' },
        { title: '3. Para publicar, use o plugin maven-publish', code: 'publishing {\n    repositories {\n        maven {\n            url \'' + url + '\'\n            credentials(PasswordCredentials)\n        }\n    }\n}' }
      ]
    }
  },
  {
    key: 'pip',
    label: 'pip',
    protocol: 'pypi',
    steps: (org, feed) => {
      const url = feedBase(org, feedProject(feed), feed.name) + '/pypi/simple/'
      return [
        { title: '1. Instale o keyring de autenticação', code: 'pip install keyring artifacts-keyring' },
        { title: '2. Configure o índice no pip.ini (Windows) ou pip.conf', code: '[global]\nindex-url=' + url },
        { title: '3. Instale um pacote', code: 'pip install <NOME_DO_PACOTE>' },
        { title: 'Ou informe o índice na linha de comando', code: 'pip install <NOME_DO_PACOTE> --index-url ' + url }
      ]
    }
  },
  {
    key: 'twine',
    label: 'twine',
    protocol: 'pypi',
    steps: (org, feed) => {
      const url = feedBase(org, feedProject(feed), feed.name) + '/pypi/upload/'
      return [
        { title: '1. Instale o twine e o keyring', code: 'pip install twine keyring artifacts-keyring' },
        { title: '2. Crie o arquivo .pypirc', code: '[distutils]\nIndex-servers =\n    ' + feed.name + '\n\n[' + feed.name + ']\nRepository = ' + url },
        { title: '3. Gere e publique o pacote', code: 'python setup.py sdist bdist_wheel\ntwine upload -r ' + feed.name + ' --config-file .pypirc dist/*' }
      ]
    }
  },
  {
    key: 'cargo',
    label: 'Cargo',
    protocol: 'cargo',
    steps: (org, feed) => {
      const base = feedBase(org, feedProject(feed), feed.name)
      return [
        { title: '1. Configure o registro em .cargo/config.toml', code: '[registries.' + feed.name + ']\nindex = "sparse+' + base + '/Cargo/index/"\n\n[registry]\nglobal-credential-providers = ["cargo:token"]' },
        { title: '2. Autentique (token pessoal com escopo Packaging)', code: 'cargo login --registry ' + feed.name },
        { title: '3. Adicione uma dependência', code: 'cargo add <NOME_DO_PACOTE> --registry ' + feed.name },
        { title: 'Publicar um crate', code: 'cargo publish --registry ' + feed.name }
      ]
    }
  },
  {
    key: 'upack',
    label: 'Universal Packages',
    protocol: 'upack',
    steps: (org, feed) => [
      { title: '1. Instale a extensão Azure DevOps da Azure CLI', code: 'az extension add --name azure-devops' },
      { title: '2. Entre na conta', code: 'az login' },
      {
        title: '3. Baixe um pacote',
        code: 'az artifacts universal download --organization https://dev.azure.com/' + org + projArgs(feed) + ' --feed ' + feed.name + ' --name <NOME_DO_PACOTE> --version <VERSAO> --path .'
      },
      {
        title: 'Publicar um pacote',
        code: 'az artifacts universal publish --organization https://dev.azure.com/' + org + projArgs(feed) + ' --feed ' + feed.name + ' --name <NOME_DO_PACOTE> --version <VERSAO> --description "<DESCRICAO>" --path .'
      }
    ]
  }
]
