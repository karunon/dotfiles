{ config, pkgs, ... }:

let
  dotfilesDir = "${config.home.homeDirectory}/.opt/github.com/karunon/dotfiles";
in
{
  # Symlink to the writable repo file so third-party installers can edit ~/.zshrc.
  home.file.".zshrc".source =
    config.lib.file.mkOutOfStoreSymlink "${dotfilesDir}/zsh/zshrc";
  home.file.".zprofile".source = ./zprofile;
  home.file.".config/sheldon/plugins.toml".source = ./sheldon/plugins.toml;
  home.file.".config/zeno/config.yml".source = ./zeno/config.yml;
}
