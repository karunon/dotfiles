{
  pkgs,
  lib,
  ...
}:
let
  # Common packages for all platforms
  commonPackages = with pkgs; [
    git
    zsh

    devenv
    sheldon

    starship

    #zellij
    tmux
    helix

    lazygit

    tree
    eza
    bat

    gh
    ghq
    fzf

    ripgrep
    lua5_1
    luarocks

    nodejs_24
    yarn
    pnpm
    deno
    bun
    playwright-driver

    go

    rustup

    uv

    colima
    docker

    herdr
    hunk
  ];

  # Linux-specific packages
  linuxPackages = with pkgs; [
    pkg-config
    openssl
    openssl.dev
    gcc14
    gnumake

    # GTK/GUI libraries (Linux only)
    glib
    gdk-pixbuf
    cairo
    pango
    atkmm
    libsoup_3
    gtk3
  ];

in
{
  home.packages = commonPackages
    ++ lib.optionals pkgs.stdenv.hostPlatform.isLinux linuxPackages;
}
