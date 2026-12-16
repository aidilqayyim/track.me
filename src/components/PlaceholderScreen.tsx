import { Card, Hint, Screen } from "@/components/ui/layout";

type Props = {
  title: string;
  description: string;
};

export function PlaceholderScreen({ title, description }: Props) {
  return (
    <Screen title={title}>
      <Card>
        <Hint>{description}</Hint>
      </Card>
    </Screen>
  );
}
