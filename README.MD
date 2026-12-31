## Server commands

sudo -i -u postgres psql

mongosh "mongodb://localhost:27017"

sudo systemctl restart mongod

cd ~/workspace/goodlang/backend

pm2 ls

htop

sudo vi /etc/nginx/nginx.conf

sudo systemctl restart nginx


Start pm2 process
`pm2 flush goodlang-server;pm2 delete goodlang-server;pm2 start ./server.js -i max --name 'goodlang-server' -- -p 3009`

`pm2 flush goodlang-app;pm2 delete goodlang-app;pm2 start npm -i max --name 'goodlang-app' -- run dev -- --host`

Start pm2 process in debug mode
`pm2 flush goodlang-server;pm2 delete goodlang-server;pm2 start ./server.js -i max --name 'goodlang-server' -- --debug -p 3009`

<h2>How to build for iOS</h2>

<h3>Prepare env</h3>
<code>npx expo install expo@latest</code>
<p></p>
<code>npx expo install --fix</code> also run <code>npx expo-doctor</code>
<p></p>
<code>npm install -g expo-cli</code> better to install local instead
<p></p>
<code>npx expo prebuild</code> may fail for Android, it's fine
<br>
<code>npx expo prebuild --platform ios</code> for iOS only
<code>npx expo prebuild --platform android</code> for Android only
<p></p>
<code>npx pod-install</code>
<p></p>

<h3>Run locally in Expo wrapper</h3>
<code>npm run</code>

<h3>Build a preview</h3>
<code>npx eas-cli@28.5.0 build --platform ios --profile production --local</code> for the first time
<br>
or
<br>
<code>**npx eas-cli@28.5.0 build --platform ios --profile production --local --non-interactive**
</code>
<br>