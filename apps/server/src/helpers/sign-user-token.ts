import jwt from 'jsonwebtoken';
import { getServerToken } from '../db/queries/server';

const signUserToken = async (userId: number, tokenVersion: number) =>
  jwt.sign({ userId, tokenVersion }, await getServerToken(), {
    expiresIn: '604800s' // 7 days
  });

export { signUserToken };
