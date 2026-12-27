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

## 5. Get more out of the statistics
Everything here is optional. The app calculates what it can from what you enter, and leaves out the rest.

**Thresholds.** Open **Vitals > Thresholds** and enter what you know: bike and running FTP, threshold pace, threshold and maximum heart rate. When a value changes, save it with a new date. Older sessions keep the scores from their time.

**Vitals.** Enter resting heart rate, HRV, body weight and sleep under **Vitals**. Heart-rate stress scores need your resting heart rate. Hike and ruck numbers and W/kg need your body weight.

**More details.** Open this part when you log a session to add heart rate, power, climb or pack weight. Garmin Connect shows these on the activity.

**FIT files.** They give exact normalized power, graded pace, time in zones and best power. On the PC, open the activity on connect.garmin.com, open its menu (gear or three dots) and export the original file. In the app choose **Add from FIT file** on the Log page. You can pick the ZIP as it is. The file is read on your device and not uploaded. Only the results are saved.

### Where the numbers come from
- **Stress score:** 100 is one hour at your threshold. The app uses the first it can: the score you typed in, power, pace, heart rate, or effort and duration. Scores from heart rate, effort, average power or an estimated graded pace are marked as estimated. The effort version, hours × (effort ÷ 10)² × 100, is a simple rule made for this app, not a published formula.
- **Heart rate score:** Banister's TRIMP compared with one hour at threshold. It uses the factor 1.92 from his formula for men. His factor for women is 1.67, which would give slightly different scores.
- **Fitness, fatigue, form:** averages over 42 and 7 days. "All endurance" is run, ride, swim and row. Strength, hikes and classes have their own curves.
- **Graded pace:** Minetti's energy cost of running on slopes. Without a FIT file it is estimated from distance, climb and descent. If you leave out the descent, the route is taken as a loop.
- **Estimated 1RM:** average of Epley and Brzycki, from sets of 1 to 10 reps.
- **Hike and ruck energy:** the LCDA backpacking equation, for level ground up to 7.2 km/h. It leaves out the climb and the terrain, so the real number is higher in the hills. The lifting work of the climb is shown separately.

## Good to know
- Vitals are health data. They sync to `training-vitals.json` in your private `training-data` repository, next to your sessions.
- Open the app once with internet on each device. After that it works offline.
- Offline sessions sync when the app is open and has a connection.
- If you edit the same session on two devices, the latest edit wins.
- If you lose a phone, delete the token on GitHub and create a new one.
- **Plan > Your data** exports a backup file with sessions and vitals, or a CSV that Excel can open.
