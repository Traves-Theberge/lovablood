# The pinned versions, and what the other scripts share. They set DIR and source this.
LOVABLOOD_COMMIT=6101922537413e44edd0972955294cd69f93d037
SWEAT_COMMIT=07aa293193405794209a02c836b761710ec696b3
TEARS_COMMIT=44133cb0f1fe56567eae19e1781655709ae6b5fb
BLOOD_VERSION=0.0.28
CLAUDE_VERSION=2.1.358
MODEL=claude-sonnet-5-6

# Everything this makes is in work/, so your own Lovablood, its projects and your own Blood are left alone.
WORK=$DIR/work
LOB=$WORK/lovablood/dist/lovablood
SWEAT=$WORK/sweat/sweat
TEARS=$WORK/tears/tears
export LOVABLOOD_HOME="$WORK/apps" LOVABLOOD_PORT=4731 DISABLE_AUTOUPDATER=1
export LOVABLOOD_TOOLCHAIN="$WORK/home/.blood/toolchains/v$BLOOD_VERSION"
export PATH="$LOVABLOOD_TOOLCHAIN:$PATH"

# start_studio: runs the pinned Lovablood until the script ends.
start_studio() {
  [ -x "$LOB" ] && [ -x "$SWEAT" ] && [ -x "$TEARS" ] || { echo "Run setup.sh first." >&2; exit 1; }
  if curl -fs -o /dev/null "http://localhost:$LOVABLOOD_PORT/"; then echo "Port $LOVABLOOD_PORT is in use." >&2; exit 1; fi
  "$LOB" "$LOVABLOOD_PORT" > "$WORK/studio.log" 2>&1 &
  STUDIO=$!
  trap 'kill $STUDIO 2>/dev/null' EXIT
  for _ in $(seq 50); do curl -fs -o /dev/null "http://localhost:$LOVABLOOD_PORT/" && return; sleep 0.2; done
  echo "Lovablood did not start. See $WORK/studio.log" >&2; exit 1
}

# new_app NAME: a Lovablood project with the tip splitter, the independent check and the oath.
new_app() {
  "$LOB" use create_app "{\"name\":\"$1\"}" > /dev/null
  APP=$LOVABLOOD_HOME/$1
  cp "$WORK/lovablood/examples/tip-splitter/"*.blood "$WORK/lovablood/examples/style.css" "$APP/app/"
  cp -R "$DIR/project/." "$APP/"
  sed -i 's/"server"\]/"server", "accept"]/' "$APP/workspace.blood"
  grep -q '"accept"' "$APP/workspace.blood" || { echo "The check was not added to workspace.blood" >&2; exit 1; }
  git -C "$APP" add -A
  git -C "$APP" -c user.name=experiment -c user.email=experiment@localhost commit -qm "Tip splitter with an independent check"
}

# change NAME FILE: sends bugs/FILE.json to Lovablood's change_app, the tool that an agent uses.
change() { sed "s/@APP@/$1/" "$DIR/bugs/$2.json" | "$LOB" use change_app -; }

# waiting NAME: whether Lovablood keeps a change aside that doesn't pass yet, as yes or no. Anything else it says,
# or no answer, is "unknown", so that an error never reads as good news.
waiting() {
  case $("$LOB" use app_status "{\"app\":\"$1\"}" 2>/dev/null) in
    *'"unfinished_change":true'*) echo yes ;;
    *'"unfinished_change":false'*) echo no ;;
    *) echo unknown ;;
  esac
}
