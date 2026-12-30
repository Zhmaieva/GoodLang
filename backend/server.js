import {backgroundTasks} from "./core/backgroundTasks.js";
import {closePdfBrowser} from "./pdf/pdfGeneration.js";
import './config/env.js';
import express from "express";
import {translationsController} from "./controllers/translationController.js";
import {healthController} from "./controllers/healthController.js";
import {accountsController} from "./controllers/accountsController.js";
import {paymentsController} from "./controllers/paymentsController.js";
import {applePaymentsController} from './controllers/applePaymentsController.js';
import {dataSyncController} from "./controllers/dataSyncController.js";
import {filesController} from "./controllers/filesController.js";
import {marathonsController} from "./controllers/marathonsController.js";
import {vocabularyController} from "./controllers/vocabularyController.js";
import {legalController} from "./controllers/legalController.js";
import {errorHandler} from "./middleware/errorHandler.js";

const args = process.argv;
const portIndex = args.indexOf('-p');
const port = (portIndex !== -1 && args[portIndex + 1]) ? parseInt(args[portIndex + 1], 10) : 3000;

const app = express();

// Manual CORS header
app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*'); // allow any origin
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    // Handle preflight requests
    if (req.method === 'OPTIONS') {
        return res.sendStatus(204); // No Content
    }
    //setTimeout(next, 6000);
    next();
});

paymentsController.mapRawJsonRoutes(app);

app.use(express.json());

translationsController.mapRoutes(app);
healthController.mapRoutes(app);
accountsController.mapRoutes(app);
paymentsController.mapRoutes(app);
applePaymentsController.mapRoutes(app);
dataSyncController.mapRoutes(app);
filesController.mapRoutes(app);
marathonsController.mapRoutes(app);
vocabularyController.mapRoutes(app);
legalController.mapRoutes(app);

// Catch-all handler for undefined routes
app.use(async (req, res) => {
    res.status(404).json({ message: 'Route not found' });
});

// Global error handler (Catches all unhandled exceptions)
app.use(errorHandler);

const server = app.listen(port, (error) => {
    if (error) {
        console.error(`Could not start server on port ${port}: ${error.message}`);
        process.exitCode = 1;
        return;
    }
    console.log(`Server is running on port ${port}`);
});

let stopping = false;
async function shutdown() {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => {
        console.error("Backend shutdown timed out before all requests and background saves finished.");
        process.exit(1);
    }, 60000);
    deadline.unref();
    try {
        await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        await backgroundTasks.drain();
        await closePdfBrowser();
        clearTimeout(deadline);
        process.exit(0);
    } catch (error) {
        console.error("Could not finish backend shutdown:", error.message);
        process.exit(1);
    }
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
