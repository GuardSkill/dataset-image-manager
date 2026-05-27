# Dataset Image Manager

Dataset Image Manager is a VS Code extension built for large-scale image dataset preview, review, and cleanup, especially for image editing training data. It is designed to work well over VS Code Remote SSH, where heavy folder refreshes and awkward delete workflows are especially painful.

## What It Is Good For

- Browsing large batches of training images quickly
- Reviewing `input/` and `output/` image pairs for image editing datasets
- Manually cleaning bad generations, broken anatomy, duplicate subjects, or mislabeled samples
- Working on remote Linux machines through VS Code Remote SSH

## Features

- Open an image folder from Explorer or the command palette
- Virtualized thumbnail grid for large folders
- Click a thumbnail to open a large preview overlay
- Use `Left` and `Right` arrow keys to switch images in preview
- Use `Esc` to close preview
- Use `Delete` or `Backspace` to remove the current image
- Right-click any thumbnail for quick actions
- When the image is under an `output/` folder, deletion also removes:
  - the matching label file with the same basename in `output/`
  - the matching image in sibling `input/`
  - the matching row in `manifest_kept.csv` when found in the dataset root
- Top-right translucent label icon in preview:
  - hover to inspect the label
  - left click to copy label text
  - right click to translate the label to Chinese

## Label Discovery

For an image named `foo.jpg`, the extension looks for:

- `foo.txt`
- `foo.prompt`

in the same folder as the image.

## Remote SSH

This extension is intended to be useful when VS Code is connected to a remote Linux machine through Remote SSH. The UI keeps review inside one webview so you can inspect and delete dataset samples without constantly triggering full explorer refreshes.

## Development

```bash
npm install
npm run compile
```

Then press `F5` in VS Code to launch an extension development host.
