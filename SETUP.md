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

## Good to know
- Open the app once with internet on each device. After that it works offline.
- Offline sessions sync when the app is open and has a connection.
- If you edit the same session on two devices, the latest edit wins.
- If you lose a phone, delete the token on GitHub and create a new one.
- **Plan > Your data** exports a backup file, or a CSV that Excel can open.
