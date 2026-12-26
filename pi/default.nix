{ config, lib, pkgs, ... }:

let
  # Nexus verifies that the PATH `pi` is an npm-style global install of
  # @earendil-works/pi-coding-agent. Nix's wrapper binary fails that check, so
  # publish the real package metadata under an npm layout and point the CLI at
  # the Nix-installed pi.
  piNexusWrapper = pkgs.writeShellScript "pi-nix-wrapper" ''
    exec "${config.home.homeDirectory}/.nix-profile/bin/pi" "$@"
  '';
in
{
  # settings.json and models.json must be real files, not Nix store symlinks:
  # Nexus refuses to read symlinked Pi settings (O_NOFOLLOW) and rewrites these
  # plus auth.json when enabling or rotating its provider.
  home.activation.piWritableConfig = lib.hm.dag.entryAfter [ "writeBoundary" ] ''
    $DRY_RUN_CMD ${pkgs.coreutils}/bin/mkdir -p "$HOME/.pi/agent"
    $DRY_RUN_CMD ${pkgs.coreutils}/bin/rm -f "$HOME/.pi/agent/settings.json" "$HOME/.pi/agent/models.json"
    $DRY_RUN_CMD ${pkgs.coreutils}/bin/install -m 0644 ${./settings.json} "$HOME/.pi/agent/settings.json"
    $DRY_RUN_CMD ${pkgs.coreutils}/bin/install -m 0644 ${./models.json} "$HOME/.pi/agent/models.json"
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
  home.file.".pi/agent/presets.json" = {
    source = ./presets.json;
    force = true;
  };
  home.file.".pi/agent/container.json" = {
    source = ./container.json;
    force = true;
  };
  home.file.".pi/agent/sandbox-profiles.json" = {
    source = ./sandbox-profiles.json;
    force = true;
  };
  home.file.".pi/agent/network-policy.json" = {
    source = ./network-policy.json;
    force = true;
  };
  home.file.".pi/agent/permissions.json" = {
    source = ./permissions.json;
    force = true;
  };
  home.file.".pi/agent/secrets.json" = {
    source = ./secrets.json;
    force = true;
  };
  home.file.".pi/agent/usage-guard.json" = {
    source = ./usage-guard.json;
    force = true;
  };
  home.file.".pi/agent/hooks.json" = {
    source = ./hooks.json;
    force = true;
  };
  home.file.".pi/agent/mcp.json" = {
    source = ./mcp.json;
    force = true;
  };
  home.file.".pi/agent/audit.json" = {
    source = ./audit.json;
    force = true;
  };
  home.file.".pi/agent/keybindings.json" = {
    source = ./keybindings/nvim.json;
    force = true;
  };
  home.file.".pi/agent/keybindings/nvim.json" = {
    source = ./keybindings/nvim.json;
    force = true;
  };
  home.file.".pi/agent/keybindings/helix.json" = {
    source = ./keybindings/helix.json;
    force = true;
  };
  home.file.".pi/agent/dotfiles-package".source = ./package;
  home.file.".pi/agent/agents".source = ./agents;

  home.sessionVariables = {
    PI_TELEMETRY = "0";
    PI_SKIP_VERSION_CHECK = "1";
    PLAYWRIGHT_BROWSERS_PATH = "${pkgs.playwright-driver.browsers}";
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
  };
}
