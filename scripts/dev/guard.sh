#!/bin/sh
# Runs a command and owns the folder it uses, given as <folder> <command...>.
# One line of input starts it. The end of input stops it and removes the
# folder, which happens however the caller ends, a kill included.
folder=$1
shift

if read -r _; then
  "$@" </dev/null &
  # The caller reads the command's output, and its end means the command ended
  exec >/dev/null 2>&1
  cat >/dev/null
fi

# The caller starts this in a process group of its own
trap '' TERM
kill -TERM 0
wait
rm -rf "$folder"
