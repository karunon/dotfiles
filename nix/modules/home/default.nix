{
  pkgs,
  ...
}:
let
  # Not hardcoded per machine: such an edit is easily committed by accident.
  # getEnv returns "" unless evaluated with --impure, hence the fallback.
  envUser = builtins.getEnv "USER";
  username = if envUser != "" then envUser else "karunon";
  homeDirectory = if pkgs.stdenv.hostPlatform.isDarwin then "/Users/${username}" else "/home/${username}";
in
{
  home = {
    inherit username homeDirectory;
    stateVersion = "24.11";
  };
  programs.home-manager.enable = true;
  imports = [
    ./packages.nix
    ../../../nvim
    ../../../emacs
    ../../../git
    ../../../zsh
    ../../../wezterm
    ../../../tmux
    ../../../pi
  ];
  programs.direnv = {
    enable = true;
    enableZshIntegration = true;
    nix-direnv.enable = true;
  };
  # Enable Claude Code CLI from overlay
  programs.claude-code = {
    enable = true;
    package = pkgs.claude-code;
  };
}
