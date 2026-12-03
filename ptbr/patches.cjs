// Changes to structs-webapp's sources that are not translation, as
// [upstream text, replacement] pairs per upstream file.
//
// structs-webapp is served by its guild and reaches the guild API at /api,
// with a session cookie, and GRASS and the chain node on the same host. This
// page hosts none of them: these patches send webapp to VitalityDAO's (0-7)
// services, as ptbr/runtime/guild.js reads them, with a bearer token instead
// of the cookie.
module.exports = {
  'js/index.js': [
    // Nothing below may run before the guild, and so its services, is known.
    // The tutorial is a simulation and needs no guild.
    ['const tutorialMode = TutorialMode.isActive();', 'if (!TutorialMode.isActive()) await __ptbr.guild.ready;\nconst tutorialMode = TutorialMode.isActive();'],
    ['`ws://${window.location.hostname}:1443`', '(__ptbr.guild.grass || `ws://${window.location.hostname}:1443`)'],
  ],
  'js/managers/SigningClientManager.js': [
    [': `ws://${window.location.hostname}:26657`)', ': (__ptbr.guild.chainWs || `ws://${window.location.hostname}:26657`))'],
  ],
  'js/api/GuildAPI.js': [
    ["this.apiUrl = '/api';", "Object.defineProperty(this, 'apiUrl', {get: () => __ptbr.guild.api, enumerable: true});"],
    // This page's guild is fixed (0-7), never looked up: /guild/this is the
    // API host's own guild, and VitalityDAO shares SN Corp's API.
    ['`${this.apiUrl}/guild/this`', '`${this.apiUrl}/guild/${__ptbr.guild.id}`'],
    // /auth/token takes the same signed login as /auth/login and answers with a bearer token.
    [
      'const jsonResponse = await this.ajax.post(`${this.apiUrl}/auth/login`, loginRequestDTO, {...options, reauthenticate: false});',
      'const jsonResponse = await this.ajax.post(`${this.apiUrl}/auth/token`, loginRequestDTO, {...options, reauthenticate: false});\n'
      + '    __ptbr.guild.setToken(jsonResponse?.success ? jsonResponse.data?.access_token : null);',
    ],
    [
      'const jsonResponse = await this.ajax.post(`${this.apiUrl}/auth/logout`, {}, options);',
      'const jsonResponse = await this.ajax.post(`${this.apiUrl}/auth/logout`, {}, options);\n    __ptbr.guild.setToken(null);',
    ],
  ],
  'js/framework/JsonAjaxer.js': [
    ["headers: {\n        'Content-Type': 'application/json'\n      },", "headers: {\n        'Content-Type': 'application/json',\n        ...__ptbr.guild.headers()\n      },"],
  ],
  'js/managers/AuthManager.js': [
    // Before any guild API call, recovery checks on chain that the player is in
    // this guild, moving them here from another guild, and stops if they are
    // not: a shared guild API may log in another guild's player (recovery.js).
    [
      'import {MenuPage} from "../framework/MenuPage";',
      'import {MenuPage} from "../framework/MenuPage";\nimport {MenuWaitingViewModel} from "../view_models/generic/MenuWaitingViewModel";',
    ],
    [
      'const primaryAddress = this.gameState.signingAccount.address;\n    const guildId = this.gameState.thisGuild.id;',
      'const primaryAddress = this.gameState.signingAccount.address;\n'
      + '    if (!await __ptbr.recovery.ensureInThisGuild(this, primaryAddress, signal, MenuWaitingViewModel.setMessage)) return false;\n'
      + '    const guildId = this.gameState.thisGuild.id;',
    ],
  ],
  // The Performance Review, ticker and Journal look their words up by key
  // (js/i18n/Copy.js). Portuguese is ptbr/copy/, through the runtime, and it is the
  // page's language whatever the browser's: the Journal reads
  // /data/journal/pt/ (ptbr/public/data/journal/pt/).
  'js/i18n/Copy.js': [
    ['  en: {...enUi, ...enObjectives, ...enSequences},\n};', '  en: {...enUi, ...enObjectives, ...enSequences},\n  pt: __ptbr.copy,\n};'],
    ["const language = (globalThis.navigator?.language ?? 'en').slice(0, 2).toLowerCase();", "const language = 'pt';"],
  ],
  'js/telemetry/OnboardingTelemetry.js': [
    // Onboarding and tutorial runs are reported under this interface's own
    // name. Guilds take a slug here (RegexPattern::SLUG), which allows the dot.
    ["ONBOARDING_INTERFACE_NAME = 'structs-webapp'", "ONBOARDING_INTERFACE_NAME = 'estrut.net'"],
    ['fetch(ENDPOINT, {', 'fetch(`${__ptbr.guild.api}/onboarding/events`, {'],
    ['navigator.sendBeacon(ENDPOINT, body)', 'navigator.sendBeacon(`${__ptbr.guild.api}/onboarding/events`, body)'],
  ],
  // The public leaderboard and spectate read the contest from VitalityDAO's
  // guild API too. The leaderboard page loads none of the game, so its first
  // read waits for the guild's services here.
  'js/api/PublicSectorBlitzAPI.js': [
    ["this.apiUrl = '/api/public/sector-blitz';", "Object.defineProperty(this, 'apiUrl', {get: () => `${__ptbr.guild.api}/public/sector-blitz`, enumerable: true});"],
    ['const response = await fetch(`${this.apiUrl}', 'await __ptbr.guild.ready;\n    const response = await fetch(`${this.apiUrl}'],
  ],
  // Like GuildAPI's: the contest API lives on the guild, not on this page's host.
  'js/api/InfluenceAPI.js': [
    ["this.apiUrl = '/api/influence';", "Object.defineProperty(this, 'apiUrl', {get: () => `${__ptbr.guild.api}/influence`, enumerable: true});"],
  ],
  // Compact points take Brazil's decimal comma: 6,3k.
  'js/util/SectorBlitzFormat.js': [
    ["? `.${tenth}` : ''", "? `,${tenth}` : ''"],
  ],
  // 'default' is the browser's own language, which may not be the page's.
  'js/util/DateFormatter.js': [
    [".toLocaleDateString(\n      'default',", ".toLocaleDateString(\n      'pt-BR',"],
    [".toLocaleTimeString(\n      'default',", ".toLocaleTimeString(\n      'pt-BR',"],
  ],
  // Exact figures are grouped as Brazil groups them: 1.075, not 1,075.
  'js/util/NumberFormatter.js': [
    [".toLocaleString('en-US')", ".toLocaleString('pt-BR')"],
  ],
  'js/view_models/account/AccountDevicesViewModel.js': [
    [".toLocaleDateString(\n      'default',", ".toLocaleDateString(\n      'pt-BR',"],
  ],
  // Display text of struct types arrives in English; type and category stay
  // as they are, since webapp's code compares them.
  'js/factories/StructTypeFactory.js': [
    ['    return structType;', `    __ptbr.fields(structType, [
      'class', 'class_abbreviation', 'unit_description',
      'primary_weapon_label', 'primary_weapon_description', 'primary_weapon_class',
      'secondary_weapon_label', 'secondary_weapon_description', 'secondary_weapon_class',
      'drive_label', 'drive_description', 'passive_weaponry_label', 'passive_weaponry_description',
      'unit_defenses_label', 'unit_defenses_description', 'ore_reserve_defenses_label',
      'ore_reserve_defenses_description', 'planetary_defenses_label', 'planetary_defenses_description',
    ]);
    return structType;`],
  ],
  // estrut.net has no recovery key step: once the player has a name, the
  // account is made (ptbr/runtime/player.js), and the key is downloaded from
  // the Account page instead.
  'js/view_models/signup/SetUsernameViewModel.js': [
    ["MenuPage.router.goto('Auth', 'signupRecoveryKeyIntro');", "MenuPage.router.goto('Auth', 'signupCreateAccount');"],
  ],
  'js/controllers/AuthController.js': [
    ['import {MenuPage} from "../framework/MenuPage";', 'import {MenuPage} from "../framework/MenuPage";\nimport {PageHeader} from "../view_models/templates/partials/PageHeader";'],
    [
      '  signupRecoveryKeyIntro() {\n',
      '  signupCreateAccount() {\n'
      + '    if (this.gameState.mnemonic === null) {\n'
      + '      this.gameState.mnemonic = this.walletManager.createMnemonic();\n'
      + '    }\n'
      + '    __ptbr.player.createAccount(this.gameState, this.authManager, {MenuPage, PageHeader});\n'
      + '  }\n\n'
      + '  signupRecoveryKeyIntro() {\n',
    ],
  ],
  // The Account page saves the player's key in place of logging out.
  'js/view_models/account/AccountIndexViewModel.js': [
    ["this.logoutBtnId = 'account-menu-logout-btn';", "this.downloadPlayerBtnId = 'account-menu-download-player-btn';"],
    [
      "document.getElementById(this.logoutBtnId).addEventListener('click', () => {\n      MenuPage.router.goto('Account', 'logoutConfirm');\n    });",
      "document.getElementById(this.downloadPlayerBtnId).addEventListener('click', () => {\n      __ptbr.player.download(this.gameState.mnemonic, this.gameState.keyPlayers[PLAYER_TYPES.PLAYER]);\n    });",
    ],
    [
      '<button id="${this.logoutBtnId}" class="sui-screen-btn sui-mod-destructive">Log Out</button>',
      '<button id="${this.downloadPlayerBtnId}" class="sui-screen-btn sui-mod-secondary" ${this.gameState.mnemonic ? \'\' : \'disabled\'}>Download Player</button>',
    ],
  ],
};
