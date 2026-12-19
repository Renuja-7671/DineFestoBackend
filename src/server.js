// Tests for src/server.js (server start-up and graceful shutdown).
// Everything external is mocked: no real server, database or scheduler is started.

jest.mock('./app', () => ({
  listen: jest.fn((port, host, callback) => callback()),
}));
jest.mock('./config/database', () => ({
  $disconnect: jest.fn().mockResolvedValue(),
}));
jest.mock('./services/forecastScheduler.service', () => ({
  startForecastScheduler: jest.fn(),
  stopForecastScheduler: jest.fn(),
}));

const app = require('./app');
const prisma = require('./config/database');
const scheduler = require('./services/forecastScheduler.service');

describe('server.js', () => {
  let handlers;
  let exitSpy;
  let logSpy;

  const loadServer = () => {
    jest.isolateModules(() => {
      require('./server');
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    handlers = {};
    jest.spyOn(process, 'on').mockImplementation((event, handler) => {
      handlers[event] = handler;
      return process;
    });
    exitSpy = jest.spyOn(process, 'exit').mockImplementation(() => {});
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    delete process.env.VERCEL;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env.VERCEL;
  });

  test('starts the server, logs start-up info and starts the forecast scheduler', () => {
    loadServer();

    expect(app.listen).toHaveBeenCalledWith(expect.anything(), '0.0.0.0', expect.any(Function));
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('Server running on port'));
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('Environment:'));
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('API URL:'));
    expect(scheduler.startForecastScheduler).toHaveBeenCalledTimes(1);
  });

  test('does not start the forecast scheduler on Vercel', () => {
    process.env.VERCEL = '1';
    loadServer();

    expect(scheduler.startForecastScheduler).not.toHaveBeenCalled();
  });

  test.each(['SIGINT', 'SIGTERM'])('%s shuts down gracefully', async (signal) => {
    loadServer();

    await handlers[signal]();

    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('Shutting down gracefully'));
    expect(scheduler.stopForecastScheduler).toHaveBeenCalledTimes(1);
    expect(prisma.$disconnect).toHaveBeenCalledTimes(1);
    expect(exitSpy).toHaveBeenCalledWith(0);
  });
});
