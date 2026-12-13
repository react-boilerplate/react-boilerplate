import PropTypes from 'prop-types';

import Ul from './Ul';
import Wrapper from './Wrapper';

function List(props) {
  const ComponentToRender = props.component;
  // If we have items, render them, otherwise render a single component
  const content = props.items ? (
    props.items.map(item => (
      <ComponentToRender key={`item-${item.id}`} item={item} />
    ))
  ) : (
    <ComponentToRender />
  );

  return (
    <Wrapper>
      <Ul>{content}</Ul>
    </Wrapper>
  );
}

List.propTypes = {
  component: PropTypes.elementType.isRequired,
  items: PropTypes.array,
};

export default List;
