#!/bin/bash
# Starts Xvfb, openbox and Firefox (remote debugging on 9222) for the window-stream tests.
pkill -f 'Xvfb :99' ; pkill -f 'firefox' ; sleep 1
rm -rf $HOME/ffprof; mkdir -p $HOME/ffprof
cat > $HOME/ffprof/user.js <<'P'
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("browser.startup.homepage_override.mstone", "ignore");
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("toolkit.telemetry.reportingpolicy.firstRun", false);
user_pref("browser.aboutwelcome.enabled", false);
user_pref("remote.active-protocols", 1);
P
# AUTOGRANT=1 skips the capture prompt (Firefox then shares the whole screen, not a picked window).
if [ "$AUTOGRANT" = 1 ]; then echo 'user_pref("media.navigator.permission.disabled", true);' >> $HOME/ffprof/user.js; fi
export DISPLAY=:99
nohup Xvfb :99 -screen 0 1280x800x24 >$HOME/xvfb.log 2>&1 &
sleep 1
nohup openbox >$HOME/openbox.log 2>&1 &
sleep 1
nohup firefox --no-remote --profile $HOME/ffprof --remote-debugging-port 9222 about:blank >$HOME/ff.log 2>&1 &
sleep 8
tail -5 $HOME/ff.log
