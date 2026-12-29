# Setting up your training log

Cost: nothing. You need one free GitHub account. Do parts 1 to 3 once, on the PC.

## 1. Put the app online
1. Sign in at github.com and create a new repository named `training-app`. Set it to **Public** (free accounts need this for hosting). It only holds the app, never your sessions.
2. Unzip the download. In the repository choose **Add file > Upload files**, drag in all the unzipped files, and commit.
3. Open the repository's **Settings > Pages**. Under Source choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.
4. After a few minutes the app is at `https://YOURNAME.github.io/training-app/`.

## 2. Create the private place for your sessions
Create a second repository named `training-data`. Set it to **Private** and tick **Add a README**.

## 3. Create the access token
1. On GitHub open your profile picture > **Settings > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token**.
2. Choose an expiration date. When the token expires, sync stops until you create a new one. Your sessions are not lost.
3. Repository access: **Only select repositories**, then `training-data`.
4. Permissions: **Contents**, set to **Read and write**.
5. Generate the token and keep it in your password manager. Treat it like a password. Never put it in the `training-app` repository.

## 4. Install on each device
- **iPhone or iPad:** open the address in Safari, tap **Share > Add to Home Screen**. Then open the app from its new icon and connect it there. Do this in that order, because the installed app keeps its own storage, separate from Safari.
- **Android:** open the address in Chrome, then menu > **Add to Home screen** or **Install app**.
- **PC:** open the address in Chrome or Edge and use the install icon in the address bar, or just bookmark it.

In the app open **Plan > Sync between devices**. Enter `YOURNAME/training-data` and the token, then tap **Connect**.

## 5. Fetch everything from Garmin automatically (optional)
Three times a day, shortly before 8:00, 14:00 and 20:00 German time, GitHub fetches your new activities, vitals, sleep and performance values. It runs inside your private `training-data` repository, so no device has to be on.

1. **Create a Garmin key.** Open https://connect.garmin.com/app/settings/personalApiToken and choose **Create Key**. Pick how long it is valid, up to one year. Garmin shows it only once.
2. **Save it on GitHub.** In `training-data` open **Settings > Secrets and variables > Actions > New repository secret**. Name: `GARMIN_PERSONAL_API_KEY`. Paste the key as the value. Never put it in a file, a chat or the `training-app` repository.
3. **Add the schedule.** In `training-data` choose **Add file > Create new file** and name it `.github/workflows/garmin.yml`. Paste the contents of `garmin/garmin.yml` from `training-app` and commit to `main`.
4. **Start it once.** Open **Actions > Garmin sync > Run workflow**. The last 3 months arrive in steps of 40 activities. Start it again, or let the next runs do the rest.

**Vitals** and **Plan** in the app show the last Garmin sync, or what went wrong.

**What counts when values differ**
- Sessions you edited or deleted in the app stay that way. Later changes in Garmin Connect are not copied.
- If you logged the same session by hand before the sync, Garmin only fills the empty fields.
- Vitals you typed in or changed stay. Garmin updates only its own values.
- **Thresholds are different: Garmin always wins.** If it has a value for FTP, threshold pace, threshold or maximum heart rate, yours is replaced at the next sync. Change it in Garmin Connect instead.
- Strength sets are what your watch recorded. Check the exercises and reps now and then.

**When the key expires,** Garmin emails you about a week before. Create a new key and update the secret. Nothing is lost, the next run fetches what is missing.

**To stop,** open **Actions > Garmin sync**, then the menu with three dots > **Disable workflow**, and delete the key at Garmin.

**Keep in mind**
- The watch has to sync with Garmin Connect first. GitHub sometimes starts jobs late. If the first run fails, a second one follows half an hour later.
- The schedule runs the script from the `main` branch of `training-app`. Whoever can change that branch could get at your Garmin key, so don't give anyone else write access.
- Garmin allows this for personal, non-commercial use.
- GitHub includes a monthly amount of computing time for private repositories. A few short runs a day should stay well below it.

## 6. Get more out of the statistics
Everything here is optional. The app calculates what it can from what you enter, and leaves out the rest.

**Thresholds.** Open **Vitals > Thresholds** and enter what you know: bike and running FTP, threshold pace, threshold and maximum heart rate. When a value changes, save it with a new date. Older sessions keep the scores from their time.

**Vitals.** Enter resting heart rate, HRV, body weight and sleep under **Vitals**. Heart-rate stress scores need your resting heart rate. Hike and ruck numbers and W/kg need your body weight.

**More details.** Open this part when you log a session to add heart rate, power, climb or pack weight. Garmin Connect shows these on the activity.

**FIT files.** They give exact normalized power, graded pace, time in zones and best power. On the PC, open the activity on connect.garmin.com, open its menu (gear or three dots) and export the original file. In the app choose **Add from FIT file** on the Log page. You can pick the ZIP as it is. The file is read on your device and not uploaded. Only the results are saved.

**Readiness.** The Log page compares HRV, resting heart rate and sleep with your own normal values. It needs 14 days of data.

**Event goal.** Under **Progress > Event goal** enter a race or a ruck. The app shows your expected fitness and form on that morning, with a taper in the last two weeks.

**Records.** Under **Progress > Records**. Fastest running times come from the Garmin sync, best power from FIT files. Records go back as far as your log does. If the watch recorded a wrong time or power, open the session and use the **Remove ... from records** link at the bottom. Wrong reps or weights can simply be corrected.

### Where the numbers come from
- **Readiness:** HRV warns when its 7-day average falls below your normal range (60-day average, plus and minus half a standard deviation), resting heart rate when it rises above it, sleep when last night was over an hour shorter than usual. Low HRV or two warnings suggest an easy day. Studies support timing hard sessions by the 7-day HRV average, with small effects. The exact rule is made for this app and is not medical advice. Trust how you feel over the hint.
- **Forecast:** continues your fitness and fatigue with the same load every week, spread evenly. The taper cuts the load by half on average over 14 days. A review by Bosquet and others (2007) found the best results with 41 to 60 % less volume over two weeks, at the same intensity and number of sessions. The app cuts the stress score, which is close to that but not the same. It names no ideal form for race day, because there is no solid evidence for one that we know of.
- **Stress score:** 100 is one hour at your threshold. The app uses the first it can: the score you typed in, power, pace, heart rate, or effort and duration. Scores from heart rate, effort, average power or an estimated graded pace are marked as estimated. The effort version, hours × (effort ÷ 10)² × 100, is a simple rule made for this app, not a published formula.
- **Heart rate score:** Banister's TRIMP compared with one hour at threshold. It uses the factor 1.92 from his formula for men. His factor for women is 1.67, which would give slightly different scores.
- **Fitness, fatigue, form:** averages over 42 and 7 days. "All endurance" is run, ride, swim and row. Strength, hikes and classes have their own curves.
- **Graded pace:** Minetti's energy cost of running on slopes. Without a FIT file it is estimated from distance, climb and descent. If you leave out the descent, the route is taken as a loop.
- **Estimated 1RM:** average of Epley and Brzycki, from sets of 1 to 10 reps.
- **Hike and ruck energy:** the LCDA backpacking equation, for level ground up to 7.2 km/h. It leaves out the climb and the terrain, so the real number is higher in the hills. The lifting work of the climb is shown separately.

## Good to know
- Vitals are health data. They sync to `training-vitals.json` in your private `training-data` repository, next to your sessions. With the Garmin sync, `garmin-sync.json` holds its last report and what it already fetched.
- Open the app once with internet on each device. After that it works offline.
- Offline sessions sync when the app is open and has a connection.
- If you edit the same session on two devices, the latest edit wins.
- If you lose a phone, delete the token on GitHub and create a new one.
- **Plan > Your data** exports a backup file with sessions and vitals, or CSV files of sessions and vitals that Excel can open.
