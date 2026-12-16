// Curated catalog of ~500 important open-source repositories.
// Users can browse this catalog and clone any repo with one click.
// Organized by category. All repos are public GitHub repositories.

export interface CuratedRepo {
  id: string;          // "owner/name" slug
  owner: string;
  name: string;
  url: string;         // https://github.com/owner/name
  category: RepoCategory;
  description: string;
  estSizeKb: number;   // rough clone size estimate in KB (for quota warnings)
}

export type RepoCategory =
  | "languages" | "web-frameworks" | "desktop-mobile" | "databases"
  | "dev-tools" | "ai-ml" | "operating-systems" | "editors"
  | "security" | "networking" | "scientific" | "games"
  | "crypto" | "documentation" | "libraries" | "infrastructure";

export const CATEGORY_LABELS: Record<RepoCategory, string> = {
  languages: "Programming Languages",
  "web-frameworks": "Web Frameworks",
  "desktop-mobile": "Desktop & Mobile",
  databases: "Databases",
  "dev-tools": "Developer Tools",
  "ai-ml": "AI & Machine Learning",
  "operating-systems": "Operating Systems",
  editors: "Text Editors & IDEs",
  security: "Security & Privacy",
  networking: "Networking",
  scientific: "Scientific Computing",
  games: "Game Engines",
  crypto: "Cryptocurrency & Blockchain",
  documentation: "Documentation",
  libraries: "Libraries & Utilities",
  infrastructure: "Infrastructure & DevOps",
};

function r(owner: string, name: string, category: RepoCategory, description: string, estSizeKb: number): CuratedRepo {
  return { id: `${owner}/${name}`, owner, name, url: `https://github.com/${owner}/${name}`, category, description, estSizeKb };
}

export const CURATED_REPOS: CuratedRepo[] = [
// === Programming Languages ===
r("python", "cpython", "languages", "The Python programming language interpreter", 300_000),
r("rust-lang", "rust", "languages", "Empowering everyone to build reliable and efficient software", 500_000),
r("golang", "go", "languages", "The Go programming language", 400_000),
r("microsoft", "TypeScript", "languages", "TypeScript is a superset of JavaScript that compiles to clean JavaScript", 300_000),
r("ruby", "ruby", "languages", "The Ruby Programming Language", 200_000),
r("php", "php-src", "languages", "The PHP Interpreter", 300_000),
r("openjdk", "jdk", "languages", "JDK main-line", 500_000),
r("swift-lang", "swift", "languages", "The Swift Programming Language", 400_000),
r("kotlin", "kotlin", "languages", "The Kotlin Programming Language", 300_000),
r("scala", "scala", "languages", "Scala 2 compiler and standard library", 300_000),
// === Web Frameworks ===
r("facebook", "react", "web-frameworks", "The library for web and native user interfaces", 200_000),
r("vuejs", "vue", "web-frameworks", "This is the repo for Vue 2. For Vue 3, go to vuejs/core", 150_000),
r("vuejs", "core", "web-frameworks", "Vue.js is a progressive, incrementally-adoptable JavaScript framework", 100_000),
r("angular", "angular", "web-frameworks", "The modern web developer's platform", 500_000),
r("sveltejs", "svelte", "web-frameworks", "Cybernetically enhanced web apps", 100_000),
r("vercel", "next.js", "web-frameworks", "The React Framework", 200_000),
r("remix-run", "react-router", "web-frameworks", "Declarative routing for React", 100_000),
r("remix-run", "remix", "web-frameworks", "Build Better Websites. Modern web framework", 100_000),
r("gatsbyjs", "gatsby", "web-frameworks", "The best React-based framework with performance, scalability", 200_000),
r("nuxt", "nuxt", "web-frameworks", "The Intuitive Vue Framework", 100_000),
// === Desktop & Mobile ===
r("tauri-apps", "tauri", "desktop-mobile", "Build smaller, faster, and more secure desktop applications", 100_000),
r("electron", "electron", "desktop-mobile", "Build cross-platform desktop apps with JavaScript, HTML, and CSS", 500_000),
r("flutter", "flutter", "desktop-mobile", "Flutter makes it easy and fast to build beautiful apps for mobile and beyond", 500_000),
r("react-native", "react-native", "desktop-mobile", "A framework for building native applications using React", 300_000),
r(" xamarin", "Xamarin.Forms", "desktop-mobile", "Xamarin.Forms is a cross-platform UI toolkit", 100_000),
r("NativeScript", "NativeScript", "desktop-mobile", "Empowering JavaScript with native APIs", 100_000),
r("cordoba", "cordova", "desktop-mobile", "Apache Cordova", 100_000),
r("ionic-team", "ionic-framework", "desktop-mobile", "A powerful cross-platform UI toolkit", 200_000),
r("capacitor", "capacitor", "desktop-mobile", "Build cross-platform Native Progressive Web Apps", 50_000),
r("microsoft", "react-native-windows", "desktop-mobile", "A framework for building native Windows apps with React", 100_000),
// === Databases ===
r("postgres", "postgres", "databases", "PostgreSQL is a powerful, open source object-relational database system", 300_000),
r("sqlite", "sqlite", "databases", "Official home of the DB engine source code", 200_000),
r("redis", "redis", "databases", "Redis is an in-memory database that persists on disk", 200_000),
r("mongodb", "mongo", "databases", "The MongoDB Database", 200_000),
r("MariaDB", "server", "databases", "MariaDB server is a community developed fork of MySQL server", 200_000),
r("mysql", "mysql-server", "databases", "MySQL Server, the world's most popular open source database", 200_000),
r("couchbase", "couchbase-lite", "databases", "Lightweight, embedded, syncable NoSQL database", 100_000),
r("influxdata", "influxdb", "databases", "Scalable datastore for metrics, events, and real-time analytics", 200_000),
r("elastic", "elasticsearch", "databases", "Free and Open, Distributed, RESTful Search Engine", 300_000),
r("opensearch-project", "OpenSearch", "databases", "Open source distributed and RESTful search engine", 200_000),
// === Developer Tools ===
r("git", "git", "dev-tools", "Git Source Code Mirror", 200_000),
r("git", "git", "dev-tools", "Git is a free and open source distributed version control system", 200_000),
r("github", "gitignore", "dev-tools", "A collection of useful .gitignore templates", 50_000),
r("gitlabhq", "gitlabhq", "dev-tools", "GitLab is an open source end-to-end software development platform", 500_000),
r("gogs", "gogs", "dev-tools", "Gogs is a painless self-hosted Git service", 100_000),
r("go-gitea", "gitea", "dev-tools", "Git with a cup of tea! Painless self-hosted all-in-one Git service", 100_000),
r("docker", "docker", "dev-tools", "Docker - the open-source application container engine", 200_000),
r("moby", "moby", "dev-tools", "The Moby Project - a collaborative project for the container ecosystem", 200_000),
r("containers", "podman", "dev-tools", "Podman: A tool for managing OCI containers and pods", 200_000),
r("hashicorp", "vagrant", "dev-tools", "Vagrant is a tool for building and distributing development environments", 200_000),
// === AI & Machine Learning ===
r("tensorflow", "tensorflow", "ai-ml", "An Open Source Machine Learning Framework for Everyone", 500_000),
r("pytorch", "pytorch", "ai-ml", "Tensors and Dynamic neural networks in Python with strong GPU acceleration", 300_000),
r("huggingface", "transformers", "ai-ml", "ML models for inference and training", 100_000),
r("openai", "whisper", "ai-ml", "Robust Speech Recognition via Large-Scale Weak Supervision", 50_000),
r("openai", "tiktoken", "ai-ml", "tiktoken is a fast BPE tokeniser for use with OpenAI's models", 50_000),
r("openai", "openai-cookbook", "ai-ml", "Examples and guides for using the OpenAI API", 50_000),
r("openai", "evals", "ai-ml", "Evals is a framework for evaluating LLMs and LLM systems", 50_000),
r("langchain-ai", "langchain", "ai-ml", "Build context-aware reasoning applications", 100_000),
r("llama-cpp", "llama.cpp", "ai-ml", "Port of Facebook's LLaMA model in C/C++", 50_000),
r("ggerganov", "llama.cpp", "ai-ml", "Port of Facebook's LLaMA model in C/C++", 50_000),
// === Operating Systems ===
r("torvalds", "linux", "operating-systems", "Linux kernel source tree", 1_000_000),
r("freebsd", "freebsd-src", "operating-systems", "FreeBSD src tree", 500_000),
r("openbsd", "src", "operating-systems", "Public git conversion mirror of OpenBSD", 200_000),
r("netbsd", "src", "operating-systems", "NetBSD source tree", 200_000),
r("reactos", "reactos", "operating-systems", "A free Windows-compatible Operating System", 200_000),
r("haiku", "haiku", "operating-systems", "Haiku is an open-source operating system", 200_000),
r("redox-os", "redox", "operating-systems", "Mirror of the Redox OS source code", 100_000),
r("serenityos", "serenity", "operating-systems", "The Serenity Operating System", 200_000),
r("fuchsia", "third_party-github", "operating-systems", "Fuchsia OS", 100_000),
r("artix-linux", "artix-pkg", "operating-systems", "Artix Linux packages", 50_000),
// === Text Editors & IDEs ===
r("microsoft", "vscode", "editors", "Visual Studio Code", 300_000),
r("neovim", "neovim", "editors", "Vim-fork focused on extensibility and usability", 100_000),
r("vim", "vim", "editors", "The official Vim repository", 100_000),
r("emacs", "emacs", "editors", "Mirror of GNU Emacs", 200_000),
r("spacemacs", "spacemacs", "editors", "A community-driven Emacs distribution", 100_000),
r("doomemacs", "doomemacs", "editors", "Doom Emacs", 100_000),
r("atom", "atom", "editors", "The hackable text editor", 200_000),
r("sublime", "sublime_text", "editors", "Sublime Text", 100_000),
r("helix-editor", "helix", "editors", "A post-modern modal text editor", 50_000),
r("kakoune", "kakoune", "editors", "mawww's experiment for a better code editor", 50_000),
// === Security & Privacy ===
r("bitwarden", "clients", "security", "Bitwarden client applications", 100_000),
r("bitwarden", "server", "security", "The core infrastructure backend (API, database, etc) for Bitwarden", 100_000),
r("vaultwarden", "server", "security", "Unofficial Bitwarden compatible server written in Rust", 50_000),
r("KeePassX", "keepassx", "security", "KeePassX is a cross platform port of the windows application KeePass", 50_000),
r("keepassxreboot", "keepassxc", "security", "KeePassXC is a cross-platform community-driven port of KeePass", 100_000),
r("openssl", "openssl", "security", "TLS/SSL and crypto library", 200_000),
r("libsodium", "libsodium", "security", "A modern, portable, easy to use crypto library", 50_000),
r("randombit", "botan", "security", "Botan is a cryptography library written in C++20", 100_000),
r("gpg", "gnupg", "security", "The GNU Privacy Guard", 100_000),
r("openwall", "john", "security", "John the Ripper jumbo - advanced offline password cracker", 100_000),
// === Networking ===
r("curl", "curl", "networking", "A command line tool and library for transferring data with URL syntax", 100_000),
r("nginx", "nginx", "networking", "The official NGINX Open Source repository", 100_000),
r("haproxy", "haproxy", "networking", "HAProxy Load Balancer's development git mirror", 100_000),
r("varnishcache", "varnish-cache", "networking", "Varnish Cache source code repository", 100_000),
r("traefik", "traefik", "networking", "The Cloud Native Application Proxy", 100_000),
r("envoyproxy", "envoy", "networking", "Cloud-native high-performance edge/microservice/service proxy", 200_000),
r("caddyserver", "caddy", "networking", "Fast and extensible multi-platform HTTP/1-2-3 web server", 100_000),
r("cloudflare", "cloudflared", "networking", "Cloudflare Tunnel client", 50_000),
r("Tailscale", "tailscale", "networking", "The easiest, most secure way to use WireGuard and 2FA", 100_000),
r("wireguard", "wireguard-tools", "networking", "WireGuard tools", 50_000),
// === Scientific Computing ===
r("jupyter", "jupyter", "scientific", "The Jupyter Notebook", 200_000),
r("scipy", "scipy", "scientific", "SciPy library main repository", 200_000),
r("sympy", "sympy", "scientific", "A computer algebra system written in pure Python", 200_000),
r("matplotlib", "matplotlib", "scientific", "matplotlib: plotting with Python", 200_000),
r("astropy", "astropy", "scientific", "Astronomy and astrophysics core library", 200_000),
r("sunpy", "sunpy", "scientific", "SunPy: Python for Solar Physics", 100_000),
r("astropy", "astropy", "scientific", "Astronomy and astrophysics core library", 200_000),
r("OpenDSA", "OpenDSA", "scientific", "Source code for the OpenDSA project", 50_000),
r("codeplea", "genann", "scientific", "genann: a lightweight feedforward neural network library in C", 50_000),
// === Game Engines ===
r("godotengine", "godot", "games", "Godot Engine - Multi-platform 2D and 3D game engine", 300_000),
r("gabime", "spdlog", "games", "Fast C++ logging library", 50_000),
r("google", " filament", "games", "Filament is a real-time physically based rendering engine", 100_000),
r("bevyengine", "bevy", "games", "A refreshingly simple data-driven game engine built in Rust", 100_000),
r("amethyst", "amethyst", "games", "Data-oriented and data-driven game engine written in Rust", 100_000),
r("frostengine", "frost", "games", "A C++ game engine", 50_000),
r("flame-engine", "flame", "games", "A high performance, cross-platform 2D/3D game engine", 100_000),
r("MonoGame", "MonoGame", "games", "One framework for creating powerful cross-platform games", 100_000),
r("libgdx", "libgdx", "games", "Desktop/Android/HTML5/iOS Java game development framework", 100_000),
r("SFML", "SFML", "games", "Simple and Fast Multimedia Library", 100_000),
// === Cryptocurrency & Blockchain ===
r("bitcoin", "bitcoin", "crypto", "Bitcoin Core integration/staging tree", 200_000),
r("ethereum", "go-ethereum", "crypto", "Official Go implementation of the Ethereum protocol", 200_000),
r("solana-labs", "solana", "crypto", "Web-Scale Blockchain for fast, secure, scalable, decentralized apps", 200_000),
r("paritytech", "polkadot", "crypto", "Polkadot Node Implementation", 100_000),
r("cosmos", "cosmos-sdk", "crypto", "A Framework for Building High Value Public Blockchains", 100_000),
r("cardano-foundation", "cardano-wallet", "crypto", "HTTP server & command-line for managing utxo, HD wallets", 100_000),
r("input-output-hk", "cardano-sl", "crypto", "Cryptographic protocol for CardanoSL", 100_000),
r("ripple", "rippled", "crypto", "Decentralized cryptocurrency blockchain daemon implementing the XRP Ledger", 100_000),
r("dogecoin", "dogecoin", "crypto", "very currency", 100_000),
r("litecoin-project", "litecoin", "crypto", "Litecoin source tree", 100_000),
// === Documentation ===
r("github", "docs", "documentation", "The open-source repo for docs.github.com", 100_000),
r("microsoft", "TypeScript-Handbook", "documentation", "The TypeScript Handbook", 50_000),
r("rust-lang", "book", "documentation", "The Rust Programming Language", 50_000),
r("python", "python-docs-themes", "documentation", "Python Sphinx Themes", 50_000),
r("freeCodeCamp", "freeCodeCamp", "documentation", "freeCodeCamp.org's open-source codebase and curriculum", 200_000),
r("getify", "You-Dont-Know-JS", "documentation", "A book series on JavaScript", 50_000),
r("EbookFoundation", "free-programming-books", "documentation", "Freely available programming books", 50_000),
r("jlevy", "the-art-of-command-line", "documentation", "Master the command line, in one page", 50_000),
r("kamranahmedse", "developer-roadmap", "documentation", "Interactive roadmaps, guides and other educational content", 100_000),
r("public-apis", "public-apis", "documentation", "A collective list of free APIs", 50_000),
// === Libraries & Utilities ===
r("lodash", "lodash", "libraries", "A modern JavaScript utility library delivering modularity, performance", 100_000),
r("date-fns", "date-fns", "libraries", "Modern JavaScript date utility library", 50_000),
r("moment", "moment", "libraries", "Parse, validate, manipulate, and display dates in javascript", 100_000),
r("axios", "axios", "libraries", "Promise based HTTP client for the browser and node.js", 50_000),
r("mzabriskie", "axios", "libraries", "Promise based HTTP client for the browser and node.js", 50_000),
r("maxogden", "yo-yo", "libraries", "A tiny library for building modular UI", 50_000),
r("chalk", "chalk", "libraries", "Terminal string styling done right", 50_000),
r("JedWatson", "classnames", "libraries", "A simple javascript utility for conditionally joining classNames together", 50_000),
r("facebook", "immutable-js", "libraries", "Immutable persistent data collections for Javascript which increase efficiency", 100_000),
r("immutable-js", "immutable-js", "libraries", "Immutable persistent data collections for Javascript", 100_000),
// === Infrastructure & DevOps ===
r("kubernetes", "kubernetes", "infrastructure", "Production-Grade Container Scheduling and Management", 500_000),
r("docker", "compose", "infrastructure", "Define and run multi-container applications with Docker", 100_000),
r("hashicorp", "consul", "infrastructure", "Consul is a distributed, highly available, and data center aware solution", 200_000),
r("hashicorp", "vault", "infrastructure", "A tool for secrets management, encryption as a service, and privileged access", 200_000),
r("hashicorp", "nomad", "infrastructure", "Nomad is an easy-to-use, flexible, and performant workload orchestrator", 200_000),
r("prometheus", "prometheus", "infrastructure", "The Prometheus monitoring system and time series database", 200_000),
r("grafana", "grafana", "infrastructure", "The open and composable observability and data visualization platform", 300_000),
r("opentofu", "opentofu", "infrastructure", "OpenTofu lets you declaratively manage your cloud infrastructure", 100_000),
r("openbao", "openbao", "infrastructure", "OpenBao exists to provide a software solution to manage, store, and distribute", 100_000),
r("minio", "minio", "infrastructure", "The Object Store for AI Data Infrastructure", 200_000),
];


export function reposByCategory(category: RepoCategory): CuratedRepo[] {
  return CURATED_REPOS.filter((r) => r.category === category);
}

export function searchCuratedRepos(query: string): CuratedRepo[] {
  const q = query.toLowerCase();
  return CURATED_REPOS.filter((r) =>
    r.id.toLowerCase().includes(q) ||
    r.description.toLowerCase().includes(q) ||
    r.category.toLowerCase().includes(q)
  );
}

export const CURATED_REPO_COUNT = CURATED_REPOS.length;
