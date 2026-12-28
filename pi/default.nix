{ config, lib, pkgs, inputs, ... }:

let
  dotfilesDir = "${config.home.homeDirectory}/.opt/github.com/karunon/dotfiles";

  piPackage = inputs.pi.packages.${pkgs.stdenv.hostPlatform.system}.default;

  piExtensions = pkgs.importNpmLock.buildNodeModules {
    npmRoot = ./npm;
    nodejs = pkgs.nodejs;
    derivationArgs.npmFlags = [ "--legacy-peer-deps" ];
  };

  npmExtensionPackages = [
    "pi-webaio"
    "pi-agent-browser-native"
    "@juicesharp/rpiv-todo"
    "@juicesharp/rpiv-ask-user-question"
    "pi-open-tui"
  ];

  npmExtensionLinks = lib.listToAttrs (map (name: {
    name = ".pi/agent/nix-packages/${name}";
    value.source = "${piExtensions}/node_modules/${name}";
  }) npmExtensionPackages);

  # Nexus verifies that the PATH `pi` is an npm-style global install of
  # @earendil-works/pi-coding-agent. Nix's wrapper binary fails that check, so
  # publish the real package metadata under an npm layout and point the CLI at
  # the Nix-installed pi.
  piNexusWrapper = pkgs.writeShellScript "pi-nix-wrapper" ''
    exec "${config.home.homeDirectory}/.nix-profile/bin/pi" "$@"
  '';
in
{
  programs.pi-coding-agent = {
    enable = true;
    package = piPackage;
    extraPackages = [ pkgs.nodejs ];
    mutableSettings = false;
    settings = (builtins.fromJSON (builtins.readFile ./settings.json)) // {
      packages = [
        "${config.home.homeDirectory}/.pi/agent/dotfiles-package"
      ] ++ map (name: "${config.home.homeDirectory}/.pi/agent/nix-packages/${name}") npmExtensionPackages;
    };
    models = builtins.fromJSON (builtins.readFile ./models.json);
    keybindings = builtins.fromJSON (builtins.readFile ./keybindings/nvim.json);
  };

  # settings.json and models.json must be real files, not Nix store symlinks:
  # Nexus refuses to read symlinked Pi settings (O_NOFOLLOW) and rewrites these
  # plus auth.json when enabling or rotating its provider.
  home.activation.piWritableConfig = lib.hm.dag.entryAfter [ "writeBoundary" ] ''
    $DRY_RUN_CMD ${pkgs.coreutils}/bin/mkdir -p "$HOME/.pi/agent"
    $DRY_RUN_CMD ${pkgs.coreutils}/bin/rm -f "$HOME/.pi/agent/settings.json" "$HOME/.pi/agent/models.json"
    $DRY_RUN_CMD ${pkgs.coreutils}/bin/install -m 0600 ${config.home.file."${config.programs.pi-coding-agent.configDir}/settings.json".source} "$HOME/.pi/agent/settings.json"
    $DRY_RUN_CMD ${pkgs.coreutils}/bin/install -m 0644 ${config.home.file."${config.programs.pi-coding-agent.configDir}/models.json".source} "$HOME/.pi/agent/models.json"
  '';

  home.activation.piNexusNpmShim = lib.hm.dag.entryAfter [ "writeBoundary" ] ''
    pi_pkg_json="$HOME/.nix-profile/lib/pi/node_modules/@earendil-works/pi-coding-agent/package.json"
    if [ -f "$pi_pkg_json" ]; then
      shim="$HOME/.local/share/pi-npm-shim/lib/node_modules/@earendil-works/pi-coding-agent"
      $DRY_RUN_CMD ${pkgs.coreutils}/bin/mkdir -p "$shim/dist/bundle" "$HOME/.local/bin"
      $DRY_RUN_CMD ${pkgs.coreutils}/bin/install -m 0644 "$pi_pkg_json" "$shim/package.json"
      $DRY_RUN_CMD ${pkgs.coreutils}/bin/install -m 0755 ${piNexusWrapper} "$shim/dist/bundle/cli.js"
      $DRY_RUN_CMD ${pkgs.coreutils}/bin/ln -sfn "$shim/dist/bundle/cli.js" "$HOME/.local/bin/pi"
    fi
  '';

  home.file = {
    # piWritableConfig replaces these with real files after activation, so the
    # next switch must not treat the existing real files as collisions.
    "${config.programs.pi-coding-agent.configDir}/settings.json".force = true;
    "${config.programs.pi-coding-agent.configDir}/models.json".force = true;
    ".pi/agent/presets.json" = {
      source = ./presets.json;
      force = true;
    };
    ".pi/agent/container.json" = {
      source = ./container.json;
      force = true;
    };
    ".pi/agent/network-policy.json" = {
      source = ./network-policy.json;
      force = true;
    };
    ".pi/agent/permissions.json" = {
      source = ./permissions.json;
      force = true;
    };
    ".pi/agent/secrets.json" = {
      source = ./secrets.json;
      force = true;
    };
    ".pi/agent/usage-guard.json" = {
      source = ./usage-guard.json;
      force = true;
    };
    ".pi/agent/mcp.json" = {
      source = ./mcp.json;
      force = true;
    };
    ".pi/agent/audit.json" = {
      source = ./audit.json;
      force = true;
    };
    ".pi/agent/dotfiles-package".source =
      config.lib.file.mkOutOfStoreSymlink "${dotfilesDir}/pi/package";
    ".pi/agent/agents".source =
      config.lib.file.mkOutOfStoreSymlink "${dotfilesDir}/pi/agents";
  } // npmExtensionLinks;

  home.sessionVariables = {
    PI_SKIP_VERSION_CHECK = "1";
    PLAYWRIGHT_BROWSERS_PATH = "${pkgs.playwright-driver.browsers}";
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
  };
}
