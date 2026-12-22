import { Alert } from 'react-native';

type TQuestion = {
  title: string;
  message: string;
  no: string;
  yes: string;
};

const showQuestion = ({ title, message, no, yes }: TQuestion) =>
  new Promise<boolean>((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: no, style: 'cancel', onPress: () => resolve(false) },
        { text: yes, onPress: () => resolve(true) }
      ],
      { cancelable: false, onDismiss: () => resolve(false) }
    );
  });

let lastQuestion: Promise<boolean> = Promise.resolve(false);

export const ask = (question: TQuestion) => {
  lastQuestion = lastQuestion.then(() => showQuestion(question));

  return lastQuestion;
};
