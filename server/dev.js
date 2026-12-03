process.env.MOCK_LOGIN = '1';
process.env.TOKEN_SECRET = process.env.TOKEN_SECRET || 'dev-secret-change-me';
require('./server');
